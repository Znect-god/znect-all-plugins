package com.znect.filebridge;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.os.Build;
import java.net.URL;
import java.io.*;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

public final class ReleaseCheckJob extends JobService {
    private static final int ID=731, NOTICE=732;
    private static final String CHANNEL="bridge_releases";
    private volatile Thread worker;
    private final android.os.Handler main=new android.os.Handler(android.os.Looper.getMainLooper());
    static boolean schedule(Context c){
        JobScheduler scheduler=c.getSystemService(JobScheduler.class);
        if(scheduler==null)return false;
        JobInfo info=new JobInfo.Builder(ID,new ComponentName(c,ReleaseCheckJob.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setPeriodic(6*60*60*1000L)
            .setPersisted(true).build();
        try{return scheduler.schedule(info)==JobScheduler.RESULT_SUCCESS;}catch(RuntimeException e){return false;}
    }
    static void stop(Context c){
        JobScheduler s=c.getSystemService(JobScheduler.class);if(s!=null)s.cancel(ID);
        NotificationManager n=c.getSystemService(NotificationManager.class);if(n!=null)n.cancel(NOTICE);
    }
    @Override public boolean onStartJob(JobParameters params){
        if(worker!=null)return false;
        Thread t=new Thread(()->{
            try{check();}catch(Exception ignored){}
            finally{Thread finished=Thread.currentThread();main.post(()->{if(worker==finished){worker=null;jobFinished(params,false);}});}
        },"bridge-release-check");
        worker=t;t.start();return true;
    }
    @Override public boolean onStopJob(JobParameters params){
        Thread t=worker;worker=null;if(t!=null)t.interrupt();
        return false;
    }
    private void check()throws Exception{
        SharedPreferences settings=getSharedPreferences("bridge_background",MODE_PRIVATE);
        String repo=settings.getString("repo","");
        if(!settings.getBoolean("enabled",false)||!TransferRules.validRepo(repo))return;
        NotificationManager manager=getSystemService(NotificationManager.class);
        if(manager==null||!manager.areNotificationsEnabled())return;
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=android.content.pm.PackageManager.PERMISSION_GRANTED)return;
        HttpsURLConnection c=(HttpsURLConnection)new URL("https://api.github.com/repos/"+repo+"/releases/latest").openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(15000);c.setReadTimeout(30000);c.setRequestProperty("Accept","application/vnd.github+json");c.setRequestProperty("User-Agent","Znect-File-Bridge/0.1.0");
        JSONObject release;
        try{
            if(c.getResponseCode()!=200)return;
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[8192];int n;
                while((n=in.read(buf))!=-1){if(Thread.currentThread().isInterrupted()||out.size()+n>4*1024*1024)return;out.write(buf,0,n);}
                release=new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8));
            }
        }finally{c.disconnect();}
        JSONArray assets=release.optJSONArray("assets");if(assets==null)return;
        StringBuilder signature=new StringBuilder(repo.toLowerCase(java.util.Locale.ROOT));int count=0;
        for(int i=0;i<assets.length()&&i<100;i++){
            JSONObject a=assets.optJSONObject(i);if(a==null||!"uploaded".equals(a.optString("state"))||a.optLong("id",0)<=0)continue;
            signature.append('|').append(a.optLong("id")).append(':').append(a.optLong("size")).append(':').append(a.optString("digest",""));count++;
        }
        if(count==0)return;
        String key=signature.toString();
        if(!settings.getBoolean("enabled",false)||!repo.equals(settings.getString("repo",""))||Thread.currentThread()!=worker||key.equals(settings.getString("lastNotice","")))return;
        manager.createNotificationChannel(new NotificationChannel(CHANNEL,"Новые файлы GitHub",NotificationManager.IMPORTANCE_DEFAULT));
        NotificationChannel channel=manager.getNotificationChannel(CHANNEL);
        if(channel==null||channel.getImportance()==NotificationManager.IMPORTANCE_NONE)return;
        Intent open=new Intent(this,MainActivity.class).putExtra("releaseNotice",true).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pending=PendingIntent.getActivity(this,NOTICE,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Notification notification=new Notification.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle("Znect File Bridge").setContentText("Файлы релиза: "+repo+" ("+count+")")
            .setContentIntent(pending).setAutoCancel(true).build();
        Thread origin=Thread.currentThread();main.post(()->{
            if(worker!=origin||!settings.getBoolean("enabled",false)||!repo.equals(settings.getString("repo","")))return;
            if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=android.content.pm.PackageManager.PERMISSION_GRANTED)return;
            try{manager.notify(NOTICE,notification);settings.edit().putString("lastNotice",key).apply();}catch(SecurityException ignored){}
        });
    }
}
