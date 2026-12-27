package id.bizni.kasir;

import android.app.job.*;
import android.content.*;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.security.keystore.*;
import android.util.Base64;
import java.io.*;
import java.security.*;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import static id.bizni.kasir.Store.require;

public final class DailyBackup extends JobService {
  static final int JOB=7040;
  static final String ALIAS="bizni.backup.v1";
  static SharedPreferences prefs(Context c){return c.getSharedPreferences("daily_backup",MODE_PRIVATE);}
  static SecretKey key(boolean create)throws Exception{
    KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
    if(ks.containsAlias(ALIAS))return (SecretKey)ks.getKey(ALIAS,null);
    require(create,"Atur ulang kata sandi backup.");
    KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
    gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
    return gen.generateKey();
  }
  static String wrap(String pass)throws Exception{
    Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.ENCRYPT_MODE,key(true));
    return Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)+"."+Base64.encodeToString(cipher.doFinal(pass.getBytes("UTF-8")),Base64.NO_WRAP);
  }
  static String unwrap(String saved)throws Exception{
    int pos=saved.indexOf('.');
    Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.DECRYPT_MODE,key(false),new GCMParameterSpec(128,Base64.decode(saved.substring(0,pos),0)));
    return new String(cipher.doFinal(Base64.decode(saved.substring(pos+1),0)),"UTF-8");
  }
  static boolean due(long now,long last,int hour){
    Calendar start=Calendar.getInstance();start.setTimeInMillis(now);
    start.set(Calendar.HOUR_OF_DAY,hour);start.set(Calendar.MINUTE,0);start.set(Calendar.SECOND,0);start.set(Calendar.MILLISECOND,0);
    if(start.getTimeInMillis()>now)start.add(Calendar.DATE,-1);
    return last<start.getTimeInMillis();
  }
  static void schedule(Context c){
    JobScheduler js=c.getSystemService(JobScheduler.class);
    if(js.getPendingJob(JOB)!=null)return;
    JobInfo info=new JobInfo.Builder(JOB,new ComponentName(c,DailyBackup.class))
      .setPersisted(true).setPeriodic(30*60000L,10*60000L).build();
    require(js.schedule(info)==JobScheduler.RESULT_SUCCESS,"Android tidak dapat menjadwalkan backup.");
  }
  static void resume(Context c){
    if(prefs(c).contains("folder"))try{schedule(c);}catch(Exception e){failed(c);}
  }
  static void release(Context c,String uri){
    if(uri!=null)try{c.getContentResolver().releasePersistableUriPermission(Uri.parse(uri),3);}catch(Exception ignored){}
  }
  static synchronized void stopDaily(Context c){
    c.getSystemService(JobScheduler.class).cancel(JOB);
    release(c,prefs(c).getString("folder",null));
    prefs(c).edit().clear().commit();
  }
  static void failed(Context c){
    prefs(c).edit().putLong("failed",System.currentTimeMillis()).apply();
  }
  static byte[] read(Context c,Uri uri)throws IOException{
    try(InputStream in=c.getContentResolver().openInputStream(uri);ByteArrayOutputStream buf=new ByteArrayOutputStream()){
      byte[] block=new byte[8192];int size;
      while((size=in.read(block))!=-1){require(buf.size()+size<=16000028,"Backup terlalu besar.");buf.write(block,0,size);}
      return buf.toByteArray();
    }
  }
  static void write(Context c,Uri uri,byte[] bytes)throws Exception{
    try(OutputStream out=c.getContentResolver().openOutputStream(uri,"wt")){out.write(bytes);out.flush();}
    require(Arrays.equals(bytes,read(c,uri)),"File tidak lengkap. Gunakan folder lain.");
  }
  static String save(Context c,Uri folder,String pass)throws Exception{
    ContentResolver cr=c.getContentResolver();
    Uri parent=DocumentsContract.buildDocumentUriUsingTree(folder,DocumentsContract.getTreeDocumentId(folder));
    byte[] bytes=Store.scheduled(c,pass);
    String file="Bizni-"+new java.text.SimpleDateFormat("yyyyMMdd-HHmmss",Locale.ROOT).format(new Date())+"-"+UUID.randomUUID().toString().substring(0,6)+".bzk";
    Uri stage=DocumentsContract.createDocument(cr,parent,"application/octet-stream",file+".part");
    require(stage!=null,"Folder tidak dapat ditulis.");
    try{
      write(c,stage,bytes);
      Uri done=DocumentsContract.renameDocument(cr,stage,file);
      require(done!=null&&Arrays.equals(bytes,read(c,done)),"Pilih folder lokal yang mendukung penyimpanan file.");
      return file;
    }catch(Exception ex){
      try{DocumentsContract.deleteDocument(cr,stage);}catch(Exception ignored){}
      throw ex;
    }
  }
  static synchronized void configure(Context c,Uri folder,int hour,String pass)throws Exception{
    String old=prefs(c).getString("folder",null);
    c.getContentResolver().takePersistableUriPermission(folder,3);
    try{
      String encrypted=wrap(pass);
      String file=save(c,folder,unwrap(encrypted));
      schedule(c);
      require(prefs(c).edit().putString("folder",folder.toString()).putString("key",encrypted).putInt("hour",hour)
        .putString("file",file).putLong("last",System.currentTimeMillis()).remove("failed").commit(),"Pengaturan tidak tersimpan.");
      if(!folder.toString().equals(old))release(c,old);
    }catch(Exception e){if(!folder.toString().equals(old))release(c,folder.toString());throw e;}
  }
  static synchronized void runBackup(Context c,boolean force)throws Exception{
    SharedPreferences p=prefs(c);
    if(!p.contains("folder")||(!force&&!due(System.currentTimeMillis(),p.getLong("last",0),p.getInt("hour",21))))return;
    try{
      String file=save(c,Uri.parse(p.getString("folder","")),unwrap(p.getString("key","")));
      p.edit().putLong("last",System.currentTimeMillis()).putString("file",file).remove("failed").commit();
    }catch(Exception ex){failed(c);throw ex;}
  }
  volatile JobParameters active;
  public boolean onStartJob(JobParameters params){
    active=params;
    new Thread(()->{
      try{runBackup(this,false);}catch(Exception ignored){}
      if(active==params)jobFinished(params,false);
    },"BizniBackup").start();
    return true;
  }
  public boolean onStopJob(JobParameters params){active=null;return false;}
}
