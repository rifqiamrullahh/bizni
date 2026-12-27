package id.bizni.kasir;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.widget.*;
import org.json.*;
import java.util.*;

final class SyncHistory {
  // Local audit data is deliberately excluded from the replicated sales snapshot.
  static void create(SQLiteDatabase db){
    db.execSQL("CREATE TABLE tills(peer TEXT PRIMARY KEY,label TEXT,seen INTEGER,synced INTEGER,online INTEGER,waiting INTEGER)");
    db.execSQL("CREATE TABLE timeline(id INTEGER PRIMARY KEY,peer TEXT,label TEXT,stamp INTEGER,event TEXT)");
    db.execSQL("CREATE INDEX timeline_peer ON timeline(peer,id)");
    db.execSQL("CREATE TABLE unconfirmed(peer TEXT,token TEXT,stamp INTEGER,operator TEXT,method TEXT,amount INTEGER,lines TEXT,PRIMARY KEY(peer,token))");
  }
  static void log(Store s,String id,String label,long at,String event){
    s.sql("INSERT INTO timeline(peer,label,stamp,event) VALUES(?,?,?,?)",id,label,at,event);
  }
  static void expire(Store s,long now){
    s.atomic(()->{
      try(Cursor c=s.query("SELECT peer,label,seen FROM tills WHERE online=1 AND seen<=?",""+(now-SyncStatus.FRESH))){
        while(c.moveToNext())log(s,c.getString(0),c.getString(1),c.getLong(2)+SyncStatus.FRESH,"Terputus");
      }
      s.sql("UPDATE tills SET online=0 WHERE online=1 AND seen<=?",now-SyncStatus.FRESH);
    });
  }
  static void report(Store s,String peer,String label,long now,long count,JSONArray orders,boolean ack)throws Exception{
    if(s.satellite())return;
    SQLiteDatabase db=s.db();db.beginTransaction();
    try{
      expire(s,now);
      String name=SyncStatus.clean(label);
      if(name.isEmpty())name="Kasir";
      long previous=-1;
      try(Cursor c=s.query("SELECT online,waiting FROM tills WHERE peer=?",peer)){
        if(!c.moveToFirst()){
          s.sql("INSERT INTO tills VALUES(?,?,?,0,1,?)",peer,name,now,count);
          log(s,peer,name,now,"Terhubung");
        }else{
          previous=c.getLong(1);
          if(c.getLong(0)==0)log(s,peer,name,now,"Terhubung kembali");
        }
      }
      if(ack&&count==0&&previous>0)log(s,peer,name,now,"Antrean selesai · "+previous+" nota");
      s.sql("UPDATE tills SET label=?,seen=?,online=1,waiting=?,synced=CASE WHEN ?=1 THEN ? ELSE synced END WHERE peer=?",name,now,count,ack?1:0,now,peer);
      if(count==0||orders!=null)s.sql("DELETE FROM unconfirmed WHERE peer=?",peer);
      if(orders!=null)for(int i=0;i<orders.length();i++){
        JSONObject row=orders.getJSONObject(i);JSONArray items=row.getJSONArray("items");
        StringBuilder lines=new StringBuilder();
        for(int j=0;j<items.length();j++){
          JSONArray item=items.getJSONArray(j);
          if(j>0)lines.append("\n");
          lines.append(item.getString(1)).append(" × ").append(item.getLong(3));
        }
        s.sql("INSERT INTO unconfirmed VALUES(?,?,?,?,?,?,?)",peer,row.getString("token"),row.getLong("at"),row.getString("operator"),row.getString("method"),row.getLong("total"),lines.toString());
      }
      db.setTransactionSuccessful();
    }finally{db.endTransaction();}
  }
  final Kasir a;
  final Store s;
  SyncHistory(Kasir app){a=app;s=app.store;}
  String time(long t){return t<=0?"Belum pernah":new java.text.SimpleDateFormat("dd MMM yyyy · HH:mm:ss",a.locale).format(new Date(t));}
  String name(String peer,String label){return label+" · "+peer.substring(0,Math.min(5,peer.length())).toUpperCase(Locale.ROOT);}
  void list(){
    s.permit(s.owner()&&!s.satellite());
    expire(s,System.currentTimeMillis());
    a.page("Riwayat sinkronisasi",false);
    a.hint(a.body,"Pilih HP untuk melihat nota tertunda dan riwayat koneksi. Data mengikuti laporan terakhir.");
    try(Cursor c=s.query("SELECT peer,label,seen,waiting FROM tills ORDER BY seen DESC")){
      if(c.getCount()==0)a.hint(a.body,"Belum ada riwayat. Riwayat dimulai saat HP kasir mengirim kabar setelah pembaruan.");
      while(c.moveToNext()){
        String id=c.getString(0),title=name(id,c.getString(1));
        boolean paired=AutoSync.prefs(a).contains("peer."+id);
        String state=!paired?"Arsip":SyncStatus.recent(c.getLong(2),System.currentTimeMillis())?"Terhubung":"Terputus";
        long n=c.getLong(3);
        a.button(a.body,title+" · "+state+"\n"+(n<0?"Antrean belum diketahui":n+" tertunda")+" · "+time(c.getLong(2)),false,()->detail(id,0,0));
      }
    }
    LinearLayout r=a.box(a.foot,true);a.button(r,"Kembali",false,a::settings);a.button(r,"Perbarui",true,this::list);
  }
  void detail(String id,int qPage,int ePage){
    s.permit(s.owner()&&!s.satellite());
    expire(s,System.currentTimeMillis());
    a.page("Riwayat HP kasir",false);
    long n;
    try(Cursor c=s.query("SELECT label,seen,synced,waiting FROM tills WHERE peer=?",id)){
      if(!c.moveToFirst()){list();return;}
      LinearLayout top=a.card();a.txt(top,name(id,c.getString(0)),19,Kasir.INK);
      a.hint(top,"Kabar terakhir · "+time(c.getLong(1))+"\nSinkron berhasil · "+time(c.getLong(2)));
      n=c.getLong(3);
    }
    a.txt(a.body,n<0?"Antrean belum diketahui":n+" transaksi tertunda",18,Kasir.INK);
    a.hint(a.body,"Transaksi baru saat offline baru terlihat setelah HP memberi kabar. Nota yang sudah diterima bisa masih menunggu konfirmasi.");
    try(Cursor c=s.query("SELECT u.token,u.stamp,u.operator,u.method,u.amount,u.lines,s.id FROM unconfirmed u LEFT JOIN sales s ON s.token=u.token WHERE u.peer=? ORDER BY u.stamp,u.token LIMIT 21 OFFSET ?",id,""+(qPage*20))){
      if(n>0&&c.getCount()==0)a.hint(a.body,"Rincian belum diterima. Perbarui aplikasi pada HP kasir.");
      for(int i=0;i<20&&c.moveToNext();i++){
        LinearLayout card=a.card();
        String code="HP-"+c.getString(0).replace("-","").toUpperCase(Locale.ROOT);
        a.txt(card,code.substring(0,Math.min(19,code.length())),16,Kasir.INK);
        a.hint(card,time(c.getLong(1))+" · "+c.getString(2)+"\n"+c.getString(5));
        a.txt(card,c.getString(3)+" · "+a.rp(c.getLong(4)),17,Kasir.INK);
        a.hint(card,c.isNull(6)?"Belum diterima":"Sudah diterima · menunggu konfirmasi");
      }
      if(qPage>0)a.button(a.body,"Nota sebelumnya",false,()->detail(id,qPage-1,ePage));
      if(c.getCount()>20)a.button(a.body,"Nota berikutnya",false,()->detail(id,qPage+1,ePage));
    }
    a.txt(a.body,"Riwayat koneksi",18,Kasir.INK);
    a.hint(a.body,"Putus dihitung setelah 90 detik tanpa kabar. Waktu mengikuti HP utama.");
    try(Cursor c=s.query("SELECT event,stamp,label FROM timeline WHERE peer=? ORDER BY id DESC LIMIT 31 OFFSET ?",id,""+(ePage*30))){
      for(int i=0;i<30&&c.moveToNext();i++){
        a.txt(a.body,c.getString(0)+" · "+c.getString(2),16,Kasir.INK);a.hint(a.body,time(c.getLong(1)));
      }
      if(ePage>0)a.button(a.body,"Lebih baru",false,()->detail(id,qPage,ePage-1));
      if(c.getCount()>30)a.button(a.body,"Lebih lama",false,()->detail(id,qPage,ePage+1));
    }
    LinearLayout r=a.box(a.foot,true);a.button(r,"Semua HP",false,this::list);a.button(r,"Perbarui",true,()->detail(id,0,0));
  }
}
