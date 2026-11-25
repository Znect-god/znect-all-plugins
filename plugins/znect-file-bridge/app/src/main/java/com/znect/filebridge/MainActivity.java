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
    private Button choose,pick,github,profiles,history,cancel,sync,recover;
    private CheckBox sorting;
    private Button background,localRecovery;
    private static final int NOTIFICATION_PERMISSION=3;
    private boolean sortActive;
    private static final int MAX_SYNC_ASSETS=100;
    private volatile boolean cancelled;
    private boolean openPickerAfterFolder, confirmShowing;
    private static final int MAX_PENDING=100;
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
        sync=button(root,"Проверить новые файлы",v->syncDialog());
        profiles=button(root,"Профили папок",v->profilesDialog());
        history=button(root,"История передач",v->historyDialog());
        recover=button(root,"Незавершённые загрузки",v->recoverQueue());
        background=button(root,"Фоновая проверка GitHub",v->backgroundDialog());
        localRecovery=button(root,"Незавершённый локальный импорт",v->recoverLocal());
        sorting=new CheckBox(this);sorting.setText("Сортировать по типу файла");sorting.setChecked(prefs.getBoolean("sortTypes",false));sorting.setOnCheckedChangeListener((b,on)->prefs.edit().putBoolean("sortTypes",on).apply());root.addView(sorting);
        cancel=button(root,"Отменить операцию",v->{cancelled=true;cancel.setEnabled(false);status.setText("Отмена…");});
        status=new TextView(this); status.setTextIsSelectable(true); status.setPadding(0,pad,0,0); root.addView(status);
        if(state!=null) { status.setText(state.getString("status","")); openPickerAfterFolder=state.getBoolean("openPicker"); }
        else status.setText("Выберите папку. Затем поделитесь файлом из ChatGPT или файлового менеджера.");
        refresh(); if(state==null) receive(getIntent());
        if(state==null&&getIntent().getBooleanExtra("releaseNotice",false))root.post(()->{if(!busy&&pending.isEmpty()&&hasFolder())checkSync(getSharedPreferences("bridge_background",MODE_PRIVATE).getString("repo",""));else if(!hasFolder())status.setText("Выберите папку, затем проверьте новые файлы.");}); else if(!pending.isEmpty()&&hasFolder()) root.post(this::confirmPending);
        if(state==null&&Intent.ACTION_MAIN.equals(getIntent().getAction())&&hasFolder()&& !getIntent().getBooleanExtra("releaseNotice",false)&&prefs.getBoolean("syncOnOpen",false)) root.post(()->{if(!busy&&pending.isEmpty()&&!prefs.contains("publicQueue"))checkSync(prefs.getString("syncRepo",""));});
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
        folder.setText("Папка: "+name); choose.setEnabled(!busy); pick.setEnabled(!busy); github.setEnabled(!busy&&hasFolder()); sync.setEnabled(!busy&&hasFolder()); profiles.setEnabled(!busy); history.setEnabled(!busy); cancel.setEnabled(busy&&!cancelled); sorting.setEnabled(!busy);background.setEnabled(!busy);localRecovery.setEnabled(!busy&&prefs.contains("localQueue"));recover.setEnabled(!busy&&prefs.contains("publicQueue"));
    }
    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out); out.putParcelableArrayList("pending",new ArrayList<>(pending)); out.putString("status",status.getText().toString()); out.putBoolean("openPicker",openPickerAfterFolder);
    }
    @Override protected void onNewIntent(Intent intent) { super.onNewIntent(intent); setIntent(intent); receive(intent); if(intent.getBooleanExtra("releaseNotice",false)&&!busy&&pending.isEmpty()&&hasFolder())checkSync(getSharedPreferences("bridge_background",MODE_PRIVATE).getString("repo","")); }
    private void receive(Intent intent) {
        if(intent==null) return;
        String a=intent.getAction(); if(!Intent.ACTION_SEND.equals(a)&&!Intent.ACTION_SEND_MULTIPLE.equals(a)) return;
        LinkedHashSet<Uri> found=new LinkedHashSet<>();
        try { if(Intent.ACTION_SEND.equals(a)) { Uri u=intent.getParcelableExtra(Intent.EXTRA_STREAM); if(u!=null) found.add(u); }
        else { ArrayList<Uri> us=intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if(us!=null) found.addAll(us); }
        ClipData clip=intent.getClipData(); if(clip!=null) for(int i=0;i<clip.getItemCount();i++) {Uri u=clip.getItemAt(i).getUri(); if(u!=null) found.add(u);}
        } catch(RuntimeException e){status.setText("Некорректные данные передачи.");return;}
        for(Uri u:found) addPending(u);
        if(found.size()>MAX_PENDING)status.setText("За один раз доступно до 100 файлов. Остальные отправьте отдельно.");
        if(found.isEmpty()||pending.isEmpty()) {status.setText("Получена ссылка или текст, а не файл. Скачайте файл и импортируйте его."); return;}
        if(busy) return;
        if(!hasFolder()) chooseFolder(); else confirmPending();
    }
    private void chooseFolder() {
        Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE); i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION|Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        startActivityForResult(i,TREE);
    }
    private void pickFiles() {
        if(!hasFolder()){openPickerAfterFolder=true;chooseFolder(); return;}
        Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT); i.setType("*/*"); i.addCategory(Intent.CATEGORY_OPENABLE); i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true); i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION); startActivityForResult(i,FILES);
    }
    @Override protected void onActivityResult(int req,int result,Intent data) {
        super.onActivityResult(req,result,data);
        if(result!=RESULT_OK||data==null) {if(req==TREE)openPickerAfterFolder=false; if(req==TREE&&!pending.isEmpty()) status.setText("Папка не выбрана. Повторите выбор или поделитесь файлом снова."); return;}
        if(req==TREE&&data.getData()!=null) {
            Uri chosen=data.getData();
            try {
                int flags=data.getFlags()&(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                if(flags!=(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION)) throw new SecurityException("Нет доступа на чтение и запись");
                getContentResolver().takePersistableUriPermission(chosen,flags);
                Uri previous=tree; tree=chosen; prefs.edit().putString("folder",tree.toString()).apply();
                if(previous!=null&&!previous.equals(chosen)&&!profileUses(previous)&&!queueUses(previous)&&!localQueueUses(previous)) try{getContentResolver().releasePersistableUriPermission(previous,flags);}catch(Exception ignored){}
                status.setText("Папка сохранена."); refresh(); if(!pending.isEmpty()){openPickerAfterFolder=false;confirmPending();} else if(openPickerAfterFolder){openPickerAfterFolder=false;pickFiles();}
            }catch(Exception e){status.setText("Не удалось сохранить доступ: "+e.getMessage());}
        } else if(req==FILES){
            ClipData clip=data.getClipData(); if(clip!=null) for(int i=0;i<clip.getItemCount();i++){Uri u=clip.getItemAt(i).getUri();addPending(u);}
            else addPending(data.getData());
            confirmPending();
        }
    }
    private void confirmPending(){
        if(pending.isEmpty()||busy||!hasFolder()||confirmShowing||isFinishing()||isDestroyed()) return;
        confirmShowing=true;
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Сохранить файлы?").setMessage("Количество: "+pending.size()+"\n"+folder.getText()).setPositiveButton("Сохранить",(d,w)->startImport()).setNegativeButton("Отмена",(d,w)->pending.clear()).setOnCancelListener(d->pending.clear()).create();
        dialog.setOnDismissListener(d->confirmShowing=false);dialog.show();
    }
    private void startImport(){
        if(busy||!hasFolder()||pending.isEmpty())return;
        if(prefs.contains("localQueue")){status.setText("Сначала возобновите или удалите предыдущую локальную очередь. Новые файлы ожидают подтверждения.");recoverLocal();return;}
        ArrayList<Uri> inputs=new ArrayList<>(pending); pending.clear(); Uri dest=tree;
        // Persist permissions only after explicit confirmation. ACTION_SEND providers may decline.
        ArrayList<Uri> durable=new ArrayList<>(), ephemeral=new ArrayList<>();
        for(Uri u:inputs){
            if(isPersistedSource(u)){durable.add(u);continue;}
            try{getContentResolver().takePersistableUriPermission(u,Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(RuntimeException ignored){}
            if(isPersistedSource(u))durable.add(u);else ephemeral.add(u);
        }
        if(!durable.isEmpty()){
            try{
                JSONArray items=new JSONArray();for(Uri u:durable)items.put(u.toString());
                JSONObject q=new JSONObject().put("folder",dest.toString()).put("sort",prefs.getBoolean("sortTypes",false)).put("items",items).put("inFlight",false);
                saveLocal(q);runLocal(q,ephemeral);
            }catch(Exception e){for(Uri u:durable)releaseSource(u);status.setText("Очередь не сохранена: "+e.getMessage());refresh();}
        }else{
            begin("Импорт файлов (без восстановления)…");
            io.execute(()->{StringBuilder log=new StringBuilder();importEphemeral(ephemeral,dest,log);finishWork(log.toString());});
        }
    }
    private boolean isPersistedSource(Uri uri){
        return getContentResolver().getPersistedUriPermissions().stream().anyMatch(p->p.getUri().equals(uri)&&p.isReadPermission());
    }
    private void releaseSource(Uri uri){
        // Never remove a directory grant used by a destination/profile.
        if(uri.equals(tree)||profileUses(uri)||queueUses(uri)||localQueueUses(uri))return;
        try{getContentResolver().releasePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(RuntimeException ignored){}
    }
    private boolean localQueueUses(Uri uri){
        try{return uri.toString().equals(new JSONObject(prefs.getString("localQueue","{}")).optString("folder"));}catch(JSONException e){return false;}
    }
    private void saveLocal(JSONObject q)throws IOException{
        if(!prefs.edit().putString("localQueue",q.toString()).commit())throw new IOException("Не удалось сохранить локальную очередь");
    }
    private void importEphemeral(ArrayList<Uri> inputs,Uri dest,StringBuilder log){
        for(Uri u:inputs){
            if(cancelled){log.append("Остальные временные файлы отправьте повторно.\n");break;}
            try{importOne(u,dest,log);}catch(Exception e){record("Импорт",displayName(u),dest,false);log.append("Ошибка: ").append(displayName(u)).append(" — ").append(e.getMessage()).append('\n');}
        }
    }
    private void importOne(Uri u,Uri dest,StringBuilder log)throws IOException{
        checkCancelled();String n=displayName(u);String mime=getContentResolver().getType(u);long size=sourceSize(u);
        try(InputStream in=getContentResolver().openInputStream(u)){
            if(in==null)throw new IOException("Файл недоступен");
            String actual=save(dest,n,mime,in,size);record("Импорт",actual,dest,true);log.append("Сохранено: ").append(actual).append('\n');
        }
    }
    private void recoverLocal(){
        if(busy)return;
        try{
            JSONObject q=new JSONObject(prefs.getString("localQueue","{}"));JSONArray list=q.getJSONArray("items");Uri dest=Uri.parse(q.getString("folder"));
            String message="Осталось файлов: "+list.length()+"\nПапка: "+DocumentsContract.getTreeDocumentId(dest);
            if(q.optBoolean("inFlight"))message+="\nПредыдущая запись могла прерваться: проверьте целевую папку. Повтор может создать дубликат.";
            new AlertDialog.Builder(this).setTitle("Локальная очередь").setMessage(message)
                .setPositiveButton("Возобновить",(d,w)->{if(writable(dest))runLocal(q,new ArrayList<>());else status.setText("Повторно выберите исходную папку назначения.");})
                .setNeutralButton("Удалить очередь",(d,w)->new AlertDialog.Builder(this).setMessage("Удалить очередь, не удаляя файлы?").setPositiveButton("Удалить",(x,y)->{
                    if(!prefs.edit().remove("localQueue").commit()){status.setText("Ошибка удаления очереди.");return;}
                    for(int i=0;i<list.length();i++)releaseSource(Uri.parse(list.optString(i)));
                    if(!dest.equals(tree)&&!profileUses(dest)&&!queueUses(dest))release(dest);
                    status.setText("Очередь удалена.");refresh();confirmPending();
                }).setNegativeButton("Отмена",null).show()).setNegativeButton("Закрыть",null).show();
        }catch(Exception e){status.setText("Повреждена локальная очередь.");new AlertDialog.Builder(this).setMessage("Удалить повреждённую очередь? Файлы останутся.").setPositiveButton("Удалить",(d,w)->{prefs.edit().remove("localQueue").commit();refresh();}).setNegativeButton("Отмена",null).show();}
    }
    private void runLocal(JSONObject q,ArrayList<Uri> ephemeral){
        if(busy)return;Uri dest=Uri.parse(q.optString("folder"));
        if(!writable(dest)){status.setText("Нет доступа к папке назначения.");return;}
        begin("Локальный импорт…");sortActive=q.optBoolean("sort");
        io.execute(()->{StringBuilder log=new StringBuilder();boolean complete=false;
            try{
                JSONArray list=q.getJSONArray("items");
                while(list.length()>0){
                    checkCancelled();Uri source=Uri.parse(list.getString(0));
                    if(!"content".equals(source.getScheme())||!isPersistedSource(source))throw new IOException("Доступ к исходному файлу утрачен: "+displayName(source));
                    q.put("inFlight",true);saveLocal(q);importOne(source,dest,log);
                    list.remove(0);q.put("inFlight",false);saveLocal(q);releaseSource(source);
                }
                if(!prefs.edit().remove("localQueue").commit())throw new IOException("Не удалось завершить очередь");
                complete=true;importEphemeral(ephemeral,dest,log);
            }catch(Exception e){log.append("Очередь сохранена: ").append(e.getMessage());if(!ephemeral.isEmpty())log.append("\nВременные файлы отправьте повторно.");}
            finally{final boolean done=complete;runOnUiThread(()->{if(done&&!dest.equals(tree)&&!profileUses(dest)&&!queueUses(dest))release(dest);});finishWork(log.toString());}
        });
    }

    private String displayName(Uri u){try(Cursor c=getContentResolver().query(u,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){if(c!=null&&c.moveToFirst()&&!c.isNull(0))return safeName(c.getString(0));}catch(Exception ignored){} return "file";}
    private long sourceSize(Uri u){try(Cursor c=getContentResolver().query(u,new String[]{OpenableColumns.SIZE},null,null,null)){if(c!=null&&c.moveToFirst()&&!c.isNull(0))return c.getLong(0);}catch(Exception ignored){}return -1;}
    static String safeName(String s){return TransferRules.safeName(s);}
    private String uniqueName(Uri dest,Uri parent,String name)throws IOException{
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(dest,DocumentsContract.getDocumentId(parent));
        Set<String> names=new HashSet<>();
        try(Cursor c=getContentResolver().query(children,new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)){if(c==null)throw new IOException("Папка недоступна");while(c.moveToNext())if(!c.isNull(0))names.add(c.getString(0).toLowerCase(Locale.ROOT));}
        return TransferRules.uniqueName(name,names);
    }
    private String save(Uri dest,String name,String mime,InputStream in,long expected)throws IOException{
        checkCancelled(); Uri parent=DocumentsContract.buildDocumentUriUsingTree(dest,DocumentsContract.getTreeDocumentId(dest));
        String category=sortActive?TransferRules.category(name):"";
        if(!category.isEmpty())parent=categoryFolder(dest,parent,category);
        String desired=uniqueName(dest,parent,safeName(name));
        Uri out=DocumentsContract.createDocument(getContentResolver(),parent,mime==null?"application/octet-stream":mime,desired);
        if(out==null)throw new IOException("Не удалось создать файл");
        try{
            long count=0; try(OutputStream stream=getContentResolver().openOutputStream(out,"w")){if(stream==null)throw new IOException("Не удалось открыть файл"); byte[] buffer=new byte[65536]; int n; while((n=in.read(buffer))!=-1){checkCancelled();if(expected>=0&&count+n>expected)throw new IOException("Размер превышает заявленный");stream.write(buffer,0,n);count+=n;}}
            checkCancelled();if(expected>=0&&expected!=count)throw new IOException("Размер файла не совпадает: "+count+" / "+expected);
            return category.isEmpty()?displayName(out):category+"/"+displayName(out);
        }catch(Exception e){boolean removed=false; try{removed=DocumentsContract.deleteDocument(getContentResolver(),out);}catch(Exception ignored){} throw new IOException(e.getMessage()+(removed?"":"; проверьте неполный файл в папке"),e);}
    }
    private void begin(String msg){cancelled=false;sortActive=prefs.getBoolean("sortTypes",false);busy=true;status.setText(msg);refresh();}
    private void finishWork(String msg){runOnUiThread(()->{if(isFinishing()||isDestroyed())return;busy=false;status.setText(msg);refresh();if(!pending.isEmpty()&&!prefs.contains("localQueue"))confirmPending();});}
    private void githubDialog(){
        if(busy||!hasFolder())return;
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);int p=(int)(20*getResources().getDisplayMetrics().density);box.setPadding(p,0,p,0);
        EditText repo=new EditText(this);repo.setSingleLine(true);repo.setHint("owner/repository");repo.setText(prefs.getString("repo",""));box.addView(repo);
        EditText token=new EditText(this);token.setSingleLine(true);token.setHint("Токен чтения (только для private)");token.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);token.setSaveEnabled(false);token.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);box.addView(token);
        TextView note=new TextView(this);note.setText("Токен используется только в памяти для этого запроса. Выбирается последний опубликованный релиз.");box.addView(note);
        new AlertDialog.Builder(this).setTitle("GitHub Releases").setView(box).setNegativeButton("Отмена",null).setPositiveButton("Найти",(d,w)->{String r=repo.getText().toString().trim();String t=token.getText().toString().trim();token.setText("");if(!validRepo(r)){status.setText("Введите owner/repository");return;}prefs.edit().putString("repo",r).apply();loadRelease(r,t);}).show();
    }
    private void loadRelease(String repo,String token){
        begin("Получение списка сборок…"); io.execute(()->{try{
            URL url=new URL("https://api.github.com/repos/"+repo+"/releases/latest"); HttpsURLConnection c=request(url,token,"application/vnd.github+json");
            JSONArray assets; try(InputStream in=c.getInputStream()){assets=new JSONObject(readText(in,4*1024*1024)).getJSONArray("assets");checkCancelled();}finally{c.disconnect();}
            ArrayList<Asset> items=parseAssets(assets);
            runOnUiThread(()->{if(isDestroyed()||isFinishing())return;busy=false;refresh();if(cancelled){status.setText("Операция отменена.");confirmPending();return;}if(items.isEmpty()){status.setText("В релизе нет файлов.");if(!pending.isEmpty())confirmPending();return;}String[] labels=items.stream().map(a->a.name+" ("+a.size+" Б)").toArray(String[]::new);boolean[] selected=new boolean[items.size()];new AlertDialog.Builder(this).setTitle("Выберите файлы").setMultiChoiceItems(labels,selected,(d,w,on)->selected[w]=on).setPositiveButton("Получить",(d,w)->{ArrayList<Asset> queue=new ArrayList<>();for(int i=0;i<items.size();i++)if(selected[i])queue.add(items.get(i));if(!queue.isEmpty())downloadQueue(repo,tree,queue,token);else confirmPending();}).setNegativeButton("Отмена",(d,w)->confirmPending()).setOnCancelListener(d->confirmPending()).show();});
        }catch(Exception e){finishWork("GitHub: "+e.getMessage());}});
    }
    private static final class Asset{final long id,size;final String name,digest;Asset(long i,String n,long s,String d){id=i;name=n;size=s;digest=d;}}
    private static ArrayList<Asset> parseAssets(JSONArray assets)throws JSONException{
        ArrayList<Asset> items=new ArrayList<>();
        for(int i=0;i<assets.length()&&items.size()<MAX_SYNC_ASSETS;i++){
            JSONObject a=assets.getJSONObject(i);long id=a.getLong("id"),size=a.getLong("size");
            if("uploaded".equals(a.optString("state"))&&id>0&&size>=0)items.add(new Asset(id,safeName(a.getString("name")),size,a.optString("digest","")));
        }
        return items;
    }
    private String syncKey(String repo,Uri dest,Asset a){return TransferRules.syncKey(repo,dest.toString(),a.id,a.size,a.digest);}
    private synchronized boolean seen(String repo,Uri dest,Asset a){return prefs.getStringSet("syncSeen",Collections.emptySet()).contains(syncKey(repo,dest,a));}
    private synchronized void markSeen(String repo,Uri dest,Asset a){
        Set<String> seen=new HashSet<>(prefs.getStringSet("syncSeen",Collections.emptySet()));
        if(seen.size()>=5000&&!seen.contains(syncKey(repo,dest,a)))return;
        seen.add(syncKey(repo,dest,a));prefs.edit().putStringSet("syncSeen",seen).commit();
    }
    private static boolean validRepo(String r){return TransferRules.validRepo(r);}
    private void backgroundDialog(){
        android.content.SharedPreferences bg=getSharedPreferences("bridge_background",MODE_PRIVATE);
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);int p=(int)(20*getResources().getDisplayMetrics().density);box.setPadding(p,0,p,0);
        EditText repo=new EditText(this);repo.setSingleLine(true);repo.setHint("owner/repository");repo.setText(bg.getString("repo",prefs.getString("syncRepo","")));box.addView(repo);
        TextView note=new TextView(this);note.setText("Проверка публичного последнего релиза примерно раз в 6 часов при наличии сети. Android может отложить её. Только уведомление, без загрузки файлов и токенов.");box.addView(note);
        new AlertDialog.Builder(this).setTitle("Фоновая проверка").setView(box).setPositiveButton("Включить",(d,w)->{
            String r=repo.getText().toString().trim();if(!validRepo(r)){status.setText("Введите owner/repository");return;}
            if(!bg.edit().putString("repo",r).putBoolean("enabled",true).remove("lastNotice").commit()){status.setText("Не удалось сохранить настройку.");return;}
            if(android.os.Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=android.content.pm.PackageManager.PERMISSION_GRANTED){
                requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},NOTIFICATION_PERMISSION);
            }else scheduleBackground();
        }).setNeutralButton("Отключить",(d,w)->{bg.edit().putBoolean("enabled",false).commit();ReleaseCheckJob.stop(this);status.setText("Фоновая проверка отключена.");}).setNegativeButton("Закрыть",null).show();
    }
    private void scheduleBackground(){
        if(!android.app.NotificationManager.class.cast(getSystemService(NOTIFICATION_SERVICE)).areNotificationsEnabled()){
            getSharedPreferences("bridge_background",MODE_PRIVATE).edit().putBoolean("enabled",false).commit();ReleaseCheckJob.stop(this);status.setText("Уведомления отключены. Фоновая проверка не включена.");return;
        }
        boolean ok=ReleaseCheckJob.schedule(this);
        if(!ok)getSharedPreferences("bridge_background",MODE_PRIVATE).edit().putBoolean("enabled",false).commit();
        status.setText(ok?"Фоновая проверка включена (примерно раз в 6 часов).":"Не удалось запланировать проверку.");
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results){
        super.onRequestPermissionsResult(request,permissions,results);
        if(request==NOTIFICATION_PERMISSION){
            if(results.length>0&&results[0]==android.content.pm.PackageManager.PERMISSION_GRANTED)scheduleBackground();
            else{getSharedPreferences("bridge_background",MODE_PRIVATE).edit().putBoolean("enabled",false).commit();ReleaseCheckJob.stop(this);status.setText("Разрешение не выдано. Фоновая проверка отключена.");}
        }
    }
    private void syncDialog(){
        if(busy||!hasFolder())return;
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);int p=(int)(20*getResources().getDisplayMetrics().density);box.setPadding(p,0,p,0);
        EditText repo=new EditText(this);repo.setSingleLine(true);repo.setHint("owner/repository");repo.setText(prefs.getString("syncRepo",prefs.getString("repo","")));box.addView(repo);
        CheckBox onOpen=new CheckBox(this);onOpen.setText("Проверять при запуске приложения");onOpen.setChecked(prefs.getBoolean("syncOnOpen",false));box.addView(onOpen);
        TextView note=new TextView(this);note.setText("Только публичный репозиторий. Новые файлы последнего релиза будут предложены для сохранения в текущую папку. Уже полученные файлы не предлагаются повторно. Никакой фоновой сети.");box.addView(note);
        new AlertDialog.Builder(this).setTitle("Синхронизация").setView(box).setPositiveButton("Проверить",(d,w)->{
            String r=repo.getText().toString().trim();if(!validRepo(r)){status.setText("Введите owner/repository");return;}
            prefs.edit().putString("syncRepo",r).putBoolean("syncOnOpen",onOpen.isChecked()).apply();checkSync(r);
        }).setNeutralButton("Отключить",(d,w)->{prefs.edit().putBoolean("syncOnOpen",false).apply();status.setText("Проверка при запуске отключена.");}).setNegativeButton("Отмена",null).show();
    }
    private void checkSync(String repo){
        if(busy||!hasFolder()||!validRepo(repo))return;
        if(prefs.contains("publicQueue")){recoverQueue();return;}
        final Uri dest=tree;begin("Проверка новых файлов…");
        io.execute(()->{try{
            HttpsURLConnection c=request(new URL("https://api.github.com/repos/"+repo+"/releases/latest"),"","application/vnd.github+json");
            ArrayList<Asset> items;
            try(InputStream in=c.getInputStream()){items=parseAssets(new JSONObject(readText(in,4*1024*1024)).getJSONArray("assets"));}finally{c.disconnect();}
            checkCancelled();items.removeIf(a->seen(repo,dest,a));
            runOnUiThread(()->{if(isDestroyed()||isFinishing())return;busy=false;refresh();
                if(cancelled){status.setText("Проверка отменена.");confirmPending();return;}
                if(!dest.equals(tree)||!hasFolder()){status.setText("Папка изменилась. Проверьте снова.");return;}
                if(items.isEmpty()){status.setText("Новых файлов нет.");confirmPending();return;}
                boolean[] selected=new boolean[items.size()];Arrays.fill(selected,true);
                String[] labels=items.stream().map(a->a.name+" ("+a.size+" Б)").toArray(String[]::new);
                new AlertDialog.Builder(this).setTitle("Новые файлы → "+folder.getText()).setMultiChoiceItems(labels,selected,(d,w,on)->selected[w]=on)
                    .setPositiveButton("Получить",(d,w)->{ArrayList<Asset> queue=new ArrayList<>();for(int i=0;i<items.size();i++)if(selected[i])queue.add(items.get(i));if(!queue.isEmpty())downloadQueue(repo,dest,queue);else confirmPending();})
                    .setNegativeButton("Отмена",(d,w)->confirmPending()).setOnCancelListener(d->confirmPending()).show();
            });
        }catch(Exception e){finishWork("Синхронизация: "+e.getMessage());}});
    }
    private boolean queueUses(Uri uri){
        try{return uri.toString().equals(new JSONObject(prefs.getString("publicQueue","{}")).optString("folder"));}catch(JSONException e){return false;}
    }
    private boolean writable(Uri uri){
        return getContentResolver().getPersistedUriPermissions().stream().anyMatch(p->p.getUri().equals(uri)&&p.isReadPermission()&&p.isWritePermission());
    }
    private void downloadQueue(String repo,Uri dest,ArrayList<Asset> assets){downloadQueue(repo,dest,assets,"");}
    private void downloadQueue(String repo,Uri dest,ArrayList<Asset> assets,String token){
        if(busy||!hasFolder()||!dest.equals(tree))return;
        if(prefs.contains("publicQueue")){recoverQueue();return;}
        try{
            JSONArray list=new JSONArray();for(Asset a:assets)list.put(new JSONObject().put("id",a.id).put("size",a.size).put("name",a.name).put("digest",a.digest));
            JSONObject q=new JSONObject().put("repo",repo).put("folder",dest.toString()).put("sort",prefs.getBoolean("sortTypes",false)).put("assets",list).put("inFlight",false).put("requiresToken",!token.isEmpty());
            persistQueue(q);runQueue(q,token);
        }catch(Exception e){status.setText("Не удалось сохранить очередь: "+e.getMessage());refresh();}
    }
    private void persistQueue(JSONObject q)throws IOException{
        if(!prefs.edit().putString("publicQueue",q.toString()).commit())throw new IOException("Не удалось записать состояние очереди");
    }
    private void clearQueue()throws IOException{
        if(!prefs.edit().remove("publicQueue").commit())throw new IOException("Не удалось удалить состояние очереди");
    }
    private void recoverQueue(){
        if(busy)return;
        try{
            JSONObject q=new JSONObject(prefs.getString("publicQueue","{}"));JSONArray list=q.getJSONArray("assets");Uri dest=Uri.parse(q.getString("folder"));
            String msg="Осталось файлов: "+list.length()+"\nПапка: "+DocumentsContract.getTreeDocumentId(dest);
            if(q.optBoolean("inFlight"))msg+="\nПредыдущая передача могла прерваться во время записи. Проверьте папку: повтор может создать файл с новым именем; неполный файл не удаляется автоматически.";
            if(!writable(dest))msg+="\nДоступ отозван. Выберите исходную папку повторно, затем возобновите.";
            if(q.optBoolean("requiresToken"))msg+="\nДля приватного репозитория потребуется повторно ввести токен чтения.";
            new AlertDialog.Builder(this).setTitle("Незавершённая очередь").setMessage(msg)
                .setPositiveButton("Возобновить",(d,w)->{if(!writable(dest)){status.setText("Нет доступа к исходной папке.");return;}resumeQueue(q);})
                .setNeutralButton("Удалить очередь",(d,w)->new AlertDialog.Builder(this).setMessage("Удалить очередь без удаления сохранённых файлов?").setPositiveButton("Удалить",(x,y)->{try{clearQueue();if(!dest.equals(tree)&&!profileUses(dest)&&!localQueueUses(dest))release(dest);status.setText("Очередь удалена.");}catch(IOException e){status.setText(e.getMessage());}refresh();}).setNegativeButton("Отмена",null).show())
                .setNegativeButton("Закрыть",null).show();
        }catch(Exception e){status.setText("Состояние очереди повреждено: "+e.getMessage());new AlertDialog.Builder(this).setMessage("Удалить повреждённую очередь? Файлы останутся.").setPositiveButton("Удалить",(d,w)->{prefs.edit().remove("publicQueue").commit();refresh();}).setNegativeButton("Отмена",null).show();}
    }
    private void resumeQueue(JSONObject q){
        if(!q.optBoolean("requiresToken")){runQueue(q,"");return;}
        EditText input=new EditText(this);input.setSingleLine(true);input.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);input.setHint("Токен GitHub только для чтения");input.setSaveEnabled(false);input.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        new AlertDialog.Builder(this).setTitle("Доступ к приватному репозиторию").setView(input).setPositiveButton("Возобновить",(d,w)->{
            String token=input.getText().toString().trim();input.setText("");
            if(token.isEmpty()){status.setText("Токен не введён.");return;}runQueue(q,token);
        }).setNegativeButton("Отмена",null).show();
    }
    private void runQueue(JSONObject q,String token){
        if(busy)return;
        final String repo=q.optString("repo");final Uri dest=Uri.parse(q.optString("folder"));
        if(!validRepo(repo)||!writable(dest)){status.setText("Репозиторий или папка недоступны.");return;}
        begin("Сохранение очереди…");sortActive=q.optBoolean("sort");
        io.execute(()->{StringBuilder log=new StringBuilder();boolean done=false;try{
            JSONArray list=q.getJSONArray("assets");
            while(list.length()>0){
                checkCancelled();JSONObject item=list.getJSONObject(0);
                Asset a=new Asset(item.getLong("id"),safeName(item.getString("name")),item.getLong("size"),item.optString("digest",""));
                if(a.id<=0||a.size<0)throw new IOException("Некорректные метаданные файла");
                if(!seen(repo,dest,a)){
                    q.put("inFlight",true);persistQueue(q);
                    String actual=downloadOne(repo,token,a,dest);
                    markSeen(repo,dest,a);record("GitHub",actual,dest,true);log.append("Сохранено: ").append(actual).append(a.digest.startsWith("sha256:")?" (SHA-256 проверен)":" (размер проверен)").append('\n');
                }else log.append("Уже получен: ").append(a.name).append('\n');
                list.remove(0);q.put("inFlight",false);persistQueue(q);
            }
            clearQueue();done=true;log.append("Очередь завершена.");
        }catch(Exception e){log.append("Очередь сохранена. ").append(e.getMessage());}
        finally{final boolean completed=done;runOnUiThread(()->{if(completed&&!dest.equals(tree)&&!profileUses(dest)&&!localQueueUses(dest))release(dest);});finishWork(log.toString());}});
    }
    private void download(String repo,String token,Asset a){
        if(busy||!hasFolder())return;
        downloadQueue(repo,tree,new ArrayList<>(Collections.singletonList(a)),token);
    }
    private String downloadOne(String repo,String token,Asset a,Uri dest)throws Exception{
        HttpsURLConnection c=null;File temp=null;try{
            URL url=new URL("https://api.github.com/repos/"+repo+"/releases/assets/"+a.id);c=request(url,token,"application/octet-stream");
            for(int i=0;i<5;i++){checkCancelled();int code=c.getResponseCode();if(code!=301&&code!=302&&code!=303&&code!=307&&code!=308)break;String loc=c.getHeaderField("Location");if(loc==null)throw new IOException("Нет адреса перенаправления");URL next=new URL(url,loc);c.disconnect();url=next;c=request(url,"","application/octet-stream");}
            if(c.getResponseCode()!=200)throw new IOException("HTTP "+c.getResponseCode());
            temp=File.createTempFile("bridge-",".part",getCacheDir()); java.security.MessageDigest sha=java.security.MessageDigest.getInstance("SHA-256");long total=0;
            try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(temp)){byte[] buf=new byte[65536];int n;while((n=in.read(buf))!=-1){checkCancelled();total+=n;if(total>a.size)throw new IOException("Размер больше заявленного");sha.update(buf,0,n);out.write(buf,0,n);}}
            checkCancelled();if(total!=a.size)throw new IOException("Размер файла не совпадает");
            if(a.digest.startsWith("sha256:")){StringBuilder hex=new StringBuilder();for(byte b:sha.digest())hex.append(String.format(Locale.ROOT,"%02x",b&255));if(!a.digest.substring(7).equalsIgnoreCase(hex.toString()))throw new IOException("SHA-256 не совпадает");}
            try(InputStream in=new FileInputStream(temp)){return save(dest,a.name,guessMime(a.name),in,a.size);}
        }finally{if(c!=null)c.disconnect();if(temp!=null)temp.delete();}
    }
    private void addPending(Uri u){
        if(u!=null&&"content".equals(u.getScheme())&&!pending.contains(u)&&pending.size()<MAX_PENDING)pending.add(u);
    }
    private Uri categoryFolder(Uri dest,Uri parent,String category)throws IOException{
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(dest,DocumentsContract.getDocumentId(parent));
        String[] cols={DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_MIME_TYPE};
        try(Cursor c=getContentResolver().query(children,cols,null,null,null)){
            if(c==null)throw new IOException("Папка недоступна");
            while(c.moveToNext())if(category.equalsIgnoreCase(c.getString(0))){
                if(!DocumentsContract.Document.MIME_TYPE_DIR.equals(c.getString(2)))throw new IOException("Имя папки занято файлом: "+category);
                return DocumentsContract.buildDocumentUriUsingTree(dest,c.getString(1));
            }
        }
        Uri result=DocumentsContract.createDocument(getContentResolver(),parent,DocumentsContract.Document.MIME_TYPE_DIR,category);
        if(result==null)throw new IOException("Не удалось создать папку "+category);
        return result;
    }
    private void checkCancelled()throws IOException{if(cancelled||Thread.currentThread().isInterrupted())throw new IOException("Операция отменена");}
    private JSONObject profileData(){try{return new JSONObject(prefs.getString("profiles","{}"));}catch(JSONException e){return new JSONObject();}}
    private boolean profileUses(Uri uri){JSONObject data=profileData();Iterator<String> keys=data.keys();while(keys.hasNext())if(uri.toString().equals(data.optString(keys.next())))return true;return false;}
    private void profilesDialog(){
        JSONObject data=profileData();ArrayList<String> names=new ArrayList<>();data.keys().forEachRemaining(names::add);Collections.sort(names);
        ArrayList<String> options=new ArrayList<>(names);options.add("Сохранить текущую папку как профиль");options.add("Удалить профиль");
        new AlertDialog.Builder(this).setTitle("Профили папок").setItems(options.toArray(new String[0]),(d,w)->{
            if(w<names.size()){
                Uri selected=Uri.parse(data.optString(names.get(w)));Uri old=tree;tree=selected;
                if(!hasFolder()){tree=old;status.setText("Доступ к папке отозван. Выберите её заново.");return;}
                prefs.edit().putString("folder",tree.toString()).apply();
                if(old!=null&&!old.equals(tree)&&!profileUses(old)&&!queueUses(old)&&!localQueueUses(old))release(old);
                refresh();status.setText("Профиль: "+names.get(w));confirmPending();
            }else if(w==names.size()){
                if(!hasFolder()){status.setText("Сначала выберите папку.");return;}
                EditText input=new EditText(this);input.setSingleLine(true);input.setHint("Forge / Clockwork / Other");
                new AlertDialog.Builder(this).setTitle("Имя профиля").setView(input).setPositiveButton("Сохранить",(a,b)->{
                    String name=input.getText().toString().trim();if(name.isEmpty()||name.length()>60){status.setText("Введите имя до 60 символов.");return;}
                    JSONObject fresh=profileData();if(fresh.length()>=12&&!fresh.has(name)){status.setText("До 12 профилей.");return;}
                    Uri old=fresh.has(name)?Uri.parse(fresh.optString(name)):null;
                    try{fresh.put(name,tree.toString());prefs.edit().putString("profiles",fresh.toString()).apply();if(old!=null&&!old.equals(tree)&&!profileUses(old)&&!queueUses(old)&&!localQueueUses(old))release(old);status.setText("Профиль сохранён: "+name);}catch(JSONException e){status.setText("Ошибка сохранения профиля.");}
                }).setNegativeButton("Отмена",null).show();
            }else if(!names.isEmpty()){
                new AlertDialog.Builder(this).setTitle("Удалить профиль (файлы останутся)").setItems(names.toArray(new String[0]),(a,b)->{
                    JSONObject fresh=profileData();Uri removed=Uri.parse(fresh.optString(names.get(b)));fresh.remove(names.get(b));prefs.edit().putString("profiles",fresh.toString()).apply();if(!removed.equals(tree)&&!profileUses(removed)&&!queueUses(removed)&&!localQueueUses(removed))release(removed);status.setText("Профиль удалён.");
                }).show();
            }
        }).setNegativeButton("Закрыть",null).show();
    }
    private void release(Uri uri){try{getContentResolver().releasePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);}catch(Exception ignored){}}
    private synchronized void record(String source,String name,Uri dest,boolean success){
        try{JSONArray old=new JSONArray(prefs.getString("history","[]"));JSONArray next=new JSONArray();
            JSONObject entry=new JSONObject().put("time",System.currentTimeMillis()).put("source",source).put("name",name).put("folder",DocumentsContract.getTreeDocumentId(dest)).put("ok",success);next.put(entry);
            for(int i=0;i<Math.min(old.length(),199);i++)next.put(old.getJSONObject(i));
            prefs.edit().putString("history",next.toString()).commit();
        }catch(Exception ignored){}
    }
    private void historyDialog(){
        ArrayList<String> rows=new ArrayList<>();try{JSONArray list=new JSONArray(prefs.getString("history","[]"));for(int i=0;i<list.length();i++){
            JSONObject e=list.getJSONObject(i);rows.add((e.optBoolean("ok")?"✓ ":"✗ ")+e.optString("name")+"\n"+e.optString("source")+" • "+java.text.DateFormat.getDateTimeInstance().format(new Date(e.optLong("time")))+"\n"+e.optString("folder"));
        }}catch(JSONException ignored){}
        if(rows.isEmpty())rows.add("История пуста");
        new AlertDialog.Builder(this).setTitle("Последние 200 передач").setItems(rows.toArray(new String[0]),null).setNegativeButton("Закрыть",null).setNeutralButton("Очистить",(d,w)->new AlertDialog.Builder(this).setMessage("Удалить только историю? Файлы останутся.").setPositiveButton("Очистить",(a,b)->prefs.edit().remove("history").apply()).setNegativeButton("Отмена",null).show()).show();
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
