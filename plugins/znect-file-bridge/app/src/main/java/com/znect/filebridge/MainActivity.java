package com.znect.filebridge;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.text.InputType;
import android.view.View;
import android.widget.*;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;

public final class MainActivity extends Activity {
    private static final int TREE=1, FILES=2;
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    private final ArrayList<Uri> pending=new ArrayList<>();
    private SharedPreferences prefs;
    private TextView folder,status;
    private Button choose,pick,github;
    private boolean busy;
    private Uri tree;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs=getSharedPreferences("bridge",MODE_PRIVATE);
        String saved=prefs.getString("folder",null);
        if(saved!=null) tree=Uri.parse(saved);
        if(state!=null) {
            ArrayList<Uri> restored=state.getParcelableArrayList("pending");
            if(restored!=null) pending.addAll(restored);
        }
        ScrollView scroll=new ScrollView(this);
        LinearLayout root=new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad=(int)(24*getResources().getDisplayMetrics().density);
        root.setPadding(pad,pad,pad,pad);
        if(android.os.Build.VERSION.SDK_INT>=35) root.setOnApplyWindowInsetsListener((v,i)->{
            android.graphics.Insets b=i.getInsets(android.view.WindowInsets.Type.systemBars());
            v.setPadding(pad+b.left,pad+b.top,pad+b.right,pad+b.bottom); return i;
        });
        scroll.addView(root); setContentView(scroll);
        TextView title=new TextView(this); title.setText("Znect File Bridge"); title.setTextSize(28); root.addView(title);
        TextView subtitle=new TextView(this); subtitle.setText("0.1.0 • Локальный обмен файлами"); root.addView(subtitle);
        folder=new TextView(this); folder.setPadding(0,pad,0,pad/2); root.addView(folder);
        choose=button(root,"Выбрать папку",v->chooseFolder());
        pick=button(root,"Импортировать файлы",v->pickFiles());
        github=button(root,"Получить сборку из GitHub",v->githubDialog());
        status=new TextView(this); status.setTextIsSelectable(true); status.setPadding(0,pad,0,0); root.addView(status);
        if(state!=null) status.setText(state.getString("status",""));
        else status.setText("Выберите папку. Затем поделитесь файлом из ChatGPT или файлового менеджера.");
        refresh(); if(state==null) receive(getIntent());
    }
    private Button button(LinearLayout parent,String text,View.OnClickListener click) {
        Button b=new Button(this); b.setText(text); b.setAllCaps(false); b.setOnClickListener(click); parent.addView(b); return b;
    }
    private boolean hasFolder() {
        if(tree==null) return false;
        return getContentResolver().getPersistedUriPermissions().stream().anyMatch(p->p.getUri().equals(tree)&&p.isReadPermission()&&p.isWritePermission());
    }
    private void refresh() {
        String name="не выбрана";
        if(hasFolder()) { try { name=DocumentsContract.getTreeDocumentId(tree); } catch(Exception ignored) {name=tree.toString();} }
        folder.setText("Папка: "+name); choose.setEnabled(!busy); pick.setEnabled(!busy); github.setEnabled(!busy&&hasFolder());
    }
    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out); out.putParcelableArrayList("pending",new ArrayList<>(pending)); out.putString("status",status.getText().toString());
    }
    @Override protected void onNewIntent(Intent intent) { super.onNewIntent(intent); setIntent(intent); receive(intent); }
    private void receive(Intent intent) {
        if(intent==null) return;
        String a=intent.getAction(); if(!Intent.ACTION_SEND.equals(a)&&!Intent.ACTION_SEND_MULTIPLE.equals(a)) return;
        LinkedHashSet<Uri> found=new LinkedHashSet<>();
        if(Intent.ACTION_SEND.equals(a)) { Uri u=intent.getParcelableExtra(Intent.EXTRA_STREAM); if(u!=null) found.add(u); }
        else { ArrayList<Uri> us=intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if(us!=null) found.addAll(us); }
        ClipData clip=intent.getClipData(); if(clip!=null) for(int i=0;i<clip.getItemCount();i++) {Uri u=clip.getItemAt(i).getUri(); if(u!=null) found.add(u);}
        for(Uri u:found) if(u!=null&&"content".equals(u.getScheme())&&!pending.contains(u)) pending.add(u);
        if(found.isEmpty()||pending.isEmpty()) {status.setText("Получена ссылка или текст, а не файл. Скачайте файл и импортируйте его."); return;}
        if(busy) return;
        if(!hasFolder()) chooseFolder(); else confirmPending();
    }
    private void chooseFolder() {
        Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE); i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION|Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        startActivityForResult(i,TREE);
    }
    private void pickFiles() {
        if(!hasFolder()){chooseFolder(); return;}
        Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT); i.setType("*/*"); i.addCategory(Intent.CATEGORY_OPENABLE); i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true); i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); startActivityForResult(i,FILES);
    }
    @Override protected void onActivityResult(int req,int result,Intent data) {
        super.onActivityResult(req,result,data);
        if(result!=RESULT_OK||data==null) {if(req==TREE&&!pending.isEmpty()) status.setText("Папка не выбрана. Повторите выбор или поделитесь файлом снова."); return;}
        if(req==TREE&&data.getData()!=null) {
            Uri chosen=data.getData();
            try {
                int flags=data.getFlags()&(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                if(flags!=(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION)) throw new SecurityException("Нет доступа на чтение и запись");
                getContentResolver().takePersistableUriPermission(chosen,flags);
                Uri previous=tree; tree=chosen; prefs.edit().putString("folder",tree.toString()).apply();
                if(previous!=null&&!previous.equals(chosen)) try{getContentResolver().releasePersistableUriPermission(previous,flags);}catch(Exception ignored){}
                status.setText("Папка сохранена."); refresh(); if(!pending.isEmpty()) confirmPending();
            }catch(Exception e){status.setText("Не удалось сохранить доступ: "+e.getMessage());}
        } else if(req==FILES){
            ClipData clip=data.getClipData(); if(clip!=null) for(int i=0;i<clip.getItemCount();i++){Uri u=clip.getItemAt(i).getUri();if(u!=null&&!pending.contains(u)) pending.add(u);}
            else if(data.getData()!=null&&!pending.contains(data.getData())) pending.add(data.getData());
            confirmPending();
        }
    }
    private void confirmPending(){
        if(pending.isEmpty()||busy||!hasFolder()) return;
        new AlertDialog.Builder(this).setTitle("Сохранить файлы?").setMessage("Количество: "+pending.size()+"\n"+folder.getText()).setPositiveButton("Сохранить",(d,w)->startImport()).setNegativeButton("Отмена",(d,w)->pending.clear()).show();
    }
    private void startImport(){
        if(busy||!hasFolder()||pending.isEmpty())return;
        ArrayList<Uri> inputs=new ArrayList<>(pending); pending.clear(); Uri dest=tree;
        begin("Импорт файлов…");
        io.execute(()->{StringBuilder log=new StringBuilder(); for(Uri u:inputs){String n="file"; try{
            n=displayName(u); String mime=getContentResolver().getType(u); long size=sourceSize(u);
            try(InputStream in=getContentResolver().openInputStream(u)){if(in==null)throw new IOException("Файл недоступен"); String actual=save(dest,n,mime,in,size); log.append("Сохранено: ").append(actual).append('\n');}
        }catch(Exception e){log.append("Ошибка: ").append(n).append(" — ").append(e.getMessage()).append('\n');}} finishWork(log.toString());});
    }
    private String displayName(Uri u){try(Cursor c=getContentResolver().query(u,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){if(c!=null&&c.moveToFirst()&&!c.isNull(0))return safeName(c.getString(0));}catch(Exception ignored){} return "file";}
    private long sourceSize(Uri u){try(Cursor c=getContentResolver().query(u,new String[]{OpenableColumns.SIZE},null,null,null)){if(c!=null&&c.moveToFirst()&&!c.isNull(0))return c.getLong(0);}catch(Exception ignored){}return -1;}
    static String safeName(String s){String clean=s==null?"file":s.replaceAll("[\\\\/\\p{Cntrl}]","_").trim(); if(clean.isEmpty()||clean.equals(".")||clean.equals(".."))return "file"; return clean;}
    private String uniqueName(Uri dest,String name)throws IOException{
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(dest,DocumentsContract.getTreeDocumentId(dest));
        Set<String> names=new HashSet<>();
        try(Cursor c=getContentResolver().query(children,new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)){if(c==null)throw new IOException("Папка недоступна");while(c.moveToNext())if(!c.isNull(0))names.add(c.getString(0));}
        if(!names.contains(name)) return name;
        int dot=name.lastIndexOf('.'); String base=dot>0?name.substring(0,dot):name, ext=dot>0?name.substring(dot):"";
        for(int i=1;i<10000;i++){String candidate=base+" ("+i+")"+ext;if(!names.contains(candidate))return candidate;}
        throw new IOException("Слишком много совпадающих имён");
    }
    private String save(Uri dest,String name,String mime,InputStream in,long expected)throws IOException{
        String desired=uniqueName(dest,safeName(name)); Uri parent=DocumentsContract.buildDocumentUriUsingTree(dest,DocumentsContract.getTreeDocumentId(dest));
        Uri out=DocumentsContract.createDocument(getContentResolver(),parent,mime==null?"application/octet-stream":mime,desired);
        if(out==null)throw new IOException("Не удалось создать файл");
        try{
            long count=0; try(OutputStream stream=getContentResolver().openOutputStream(out,"w")){if(stream==null)throw new IOException("Не удалось открыть файл"); byte[] buffer=new byte[65536]; int n; while((n=in.read(buffer))!=-1){stream.write(buffer,0,n);count+=n;}}
            if(expected>=0&&expected!=count)throw new IOException("Размер файла не совпадает: "+count+" / "+expected);
            return displayName(out);
        }catch(Exception e){boolean removed=false; try{removed=DocumentsContract.deleteDocument(getContentResolver(),out);}catch(Exception ignored){} throw new IOException(e.getMessage()+(removed?"":"; проверьте неполный файл в папке"),e);}
    }
    private void begin(String msg){busy=true;status.setText(msg);refresh();}
    private void finishWork(String msg){runOnUiThread(()->{if(isFinishing()||isDestroyed())return;busy=false;status.setText(msg);refresh();if(!pending.isEmpty())confirmPending();});}
    private void githubDialog(){
        if(busy||!hasFolder())return;
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);int p=(int)(20*getResources().getDisplayMetrics().density);box.setPadding(p,0,p,0);
        EditText repo=new EditText(this);repo.setSingleLine(true);repo.setHint("owner/repository");repo.setText(prefs.getString("repo",""));box.addView(repo);
        EditText token=new EditText(this);token.setSingleLine(true);token.setHint("Токен чтения (только для private)");token.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);box.addView(token);
        TextView note=new TextView(this);note.setText("Токен используется только в памяти для этого запроса. Выбирается последний опубликованный релиз.");box.addView(note);
        new AlertDialog.Builder(this).setTitle("GitHub Releases").setView(box).setNegativeButton("Отмена",null).setPositiveButton("Найти",(d,w)->{String r=repo.getText().toString().trim();String t=token.getText().toString().trim();token.setText("");if(!r.matches("[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+")||Arrays.asList(r.split("/")).contains("..")||Arrays.asList(r.split("/")).contains(".")){status.setText("Введите owner/repository");return;}prefs.edit().putString("repo",r).apply();loadRelease(r,t);}).show();
    }
    private void loadRelease(String repo,String token){
        begin("Получение списка сборок…"); io.execute(()->{try{
            URL url=new URL("https://api.github.com/repos/"+repo+"/releases/latest"); HttpsURLConnection c=request(url,token,"application/vnd.github+json");
            JSONArray assets; try(InputStream in=c.getInputStream()){assets=new JSONObject(readText(in,4*1024*1024)).getJSONArray("assets");}finally{c.disconnect();}
            ArrayList<Asset> items=new ArrayList<>();for(int i=0;i<assets.length();i++){JSONObject a=assets.getJSONObject(i);if("uploaded".equals(a.optString("state")))items.add(new Asset(a.getLong("id"),safeName(a.getString("name")),a.getLong("size"),a.optString("digest","")));}
            runOnUiThread(()->{if(isDestroyed()||isFinishing())return;busy=false;refresh();if(items.isEmpty()){status.setText("В релизе нет файлов.");if(!pending.isEmpty())confirmPending();return;}String[] labels=items.stream().map(a->a.name+" ("+a.size+" Б)").toArray(String[]::new);new AlertDialog.Builder(this).setTitle("Выберите файл").setItems(labels,(d,w)->download(repo,token,items.get(w))).setNegativeButton("Отмена",(d,w)->confirmPending()).setOnCancelListener(d->confirmPending()).show();});
        }catch(Exception e){finishWork("GitHub: "+e.getMessage());}});
    }
    private static final class Asset{final long id,size;final String name,digest;Asset(long i,String n,long s,String d){id=i;name=n;size=s;digest=d;}}
    private void download(String repo,String token,Asset a){
        if(busy||!hasFolder())return; Uri dest=tree;begin("Скачивание: "+a.name);
        io.execute(()->{HttpsURLConnection c=null;File temp=null;try{
            URL url=new URL("https://api.github.com/repos/"+repo+"/releases/assets/"+a.id);c=request(url,token,"application/octet-stream");
            for(int i=0;i<5;i++){int code=c.getResponseCode();if(code!=301&&code!=302&&code!=303&&code!=307&&code!=308)break;String loc=c.getHeaderField("Location");if(loc==null)throw new IOException("Нет адреса перенаправления");URL next=new URL(url,loc);c.disconnect();url=next;c=request(url,"","application/octet-stream");}
            if(c.getResponseCode()!=200)throw new IOException("HTTP "+c.getResponseCode());
            temp=File.createTempFile("bridge-",".part",getCacheDir()); java.security.MessageDigest sha=java.security.MessageDigest.getInstance("SHA-256");long total=0;
            try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(temp)){byte[] buf=new byte[65536];int n;while((n=in.read(buf))!=-1){total+=n;if(total>a.size)throw new IOException("Размер больше заявленного");sha.update(buf,0,n);out.write(buf,0,n);}}
            if(total!=a.size)throw new IOException("Размер файла не совпадает");
            if(a.digest.startsWith("sha256:")){StringBuilder hex=new StringBuilder();for(byte b:sha.digest())hex.append(String.format(Locale.ROOT,"%02x",b&255));if(!a.digest.substring(7).equalsIgnoreCase(hex.toString()))throw new IOException("SHA-256 не совпадает");}
            try(InputStream in=new FileInputStream(temp)){String actual=save(dest,a.name,guessMime(a.name),in,a.size);finishWork("Сохранено: "+actual+(a.digest.startsWith("sha256:")?"\nSHA-256 проверен":"\nРазмер проверен; хеш не предоставлен"));}
        }catch(Exception e){finishWork("GitHub: "+e.getMessage());}finally{if(c!=null)c.disconnect();if(temp!=null)temp.delete();}});
    }
    private static String guessMime(String name){
        int dot=name.lastIndexOf('.'); if(dot<0)return "application/octet-stream";
        String ext=name.substring(dot+1).toLowerCase(Locale.ROOT);
        if(ext.equals("apk"))return "application/vnd.android.package-archive";
        String mime=android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        return mime==null?"application/octet-stream":mime;
    }
    private static HttpsURLConnection request(URL url,String token,String accept)throws IOException{
        String h=url.getHost().toLowerCase(Locale.ROOT);
        if(!"https".equals(url.getProtocol())||url.getUserInfo()!=null||(url.getPort()!=-1&&url.getPort()!=443)||!(h.equals("api.github.com")||h.equals("github.com")||h.endsWith(".githubusercontent.com")))throw new IOException("Недопустимый адрес загрузки");
        HttpsURLConnection c=(HttpsURLConnection)url.openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(15000);c.setReadTimeout(30000);c.setRequestProperty("User-Agent","Znect-File-Bridge/0.1.0");c.setRequestProperty("Accept",accept);
        if(h.equals("api.github.com")&&!token.isEmpty())c.setRequestProperty("Authorization","Bearer "+token);return c;
    }
    private static String readText(InputStream in,int max)throws IOException{ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1){if(out.size()+n>max)throw new IOException("Слишком большой ответ");out.write(b,0,n);}return new String(out.toByteArray(),StandardCharsets.UTF_8);}
}
