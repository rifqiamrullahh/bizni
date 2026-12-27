package id.bizni.kasir;

import android.app.AlertDialog;
import android.content.*;
import android.os.Build;
import android.view.*;
import android.widget.*;
import java.util.*;

final class SyncStatus {
  static final long FRESH=90000;
  static boolean recent(long seen,long now){return seen>0&&now>=seen&&now-seen<FRESH;}
  static String clean(String s){
    String t=s.replaceAll("[\\p{C}]"," ").trim();
    return t.substring(0,Math.min(28,t.length()));
  }
  static String name(SharedPreferences p){
    return clean(p==null?Build.MODEL:p.getString("label",Build.MODEL));
  }
  static void record(SharedPreferences p,String id,String label,long count,boolean success){
    record(p,id,label,count,success,-1);
  }
  static void record(SharedPreferences p,String id,String label,long count,boolean success,long age){
    if(p==null||!p.getBoolean("enabled",false))return;
    String prefix="report."+id+".";
    long now=System.currentTimeMillis();
    SharedPreferences.Editor e=p.edit().putLong(prefix+"seen",now).putString(prefix+"name",clean(label))
      .putLong(prefix+"count",count).putBoolean(prefix+"waiting",!success);
    if(count>0){
      long since=age>=0?now-Math.min(age,now-1):p.getLong(prefix+"since",now);
      e.putLong(prefix+"since",since);
    }else e.remove(prefix+"since");
    if(success)e.putLong(prefix+"synced",now);
    e.apply();
  }
  final Kasir app;
  final SharedPreferences prefs;
  final TextView strip;
  TextView details;
  AlertDialog dialog;
  SyncStatus(Kasir a){
    app=a;prefs=AutoSync.prefs(a);
    strip=a.add(a.shell,new TextView(a),0);
    strip.setTag("sync-status");strip.setGravity(Gravity.CENTER_VERTICAL);
    strip.setMinHeight(a.dp(48));strip.setPadding(a.dp(16),a.dp(5),a.dp(12),a.dp(5));
    Ui.leading(a,strip,"wifi",Kasir.MUTED);strip.setTextSize(13);strip.setFocusable(true);
    strip.setOnClickListener(v->show());
    strip.addOnAttachStateChangeListener(new View.OnAttachStateChangeListener(){
      public void onViewAttachedToWindow(View v){v.post(tick);}
      public void onViewDetachedFromWindow(View v){v.removeCallbacks(tick);}
    });
    update();
  }
  final Runnable tick=new Runnable(){public void run(){
    if(!strip.isAttachedToWindow())return;
    if(app.logged&&!app.busy&&strip.isShown()&&(app.hasWindowFocus()||dialog!=null&&dialog.isShowing()))update();
    strip.postDelayed(this,3000);
  }};
  String when(long t){return t>0?app.time(t):"Belum pernah";}
  void update(){
    boolean client=app.store.satellite(),enabled=prefs.getBoolean("enabled",false);
    long now=System.currentTimeMillis(),pending=client?app.store.pending():0,last=0;
    List<String> ids=new ArrayList<>();
    if(client&&enabled)ids.add("main");
    if(!client)for(String key:prefs.getAll().keySet())if(key.startsWith("peer."))ids.add(key.substring(5));
    Collections.sort(ids);
    int live=0,unknown=0;
    StringBuilder rows=new StringBuilder();
    String only="";
    for(String id:ids){
      String prefix="report."+id+".";
      String label=prefs.getString(prefix+"name","");
      if(label.isEmpty())label=client?"HP utama":"HP tambahan";
      if(!client)label+=" · "+id.substring(0,Math.min(5,id.length())).toUpperCase(Locale.ROOT);
      only=label;
      long seen=prefs.getLong(prefix+"seen",0),ok=prefs.getLong(prefix+"synced",0);
      boolean connected=AutoSync.running&&recent(seen,now);
      boolean waiting=prefs.getBoolean(prefix+"waiting",false);
      long count=client?pending:prefs.getLong(prefix+"count",-1);
      if(connected)live++;
      if(!client){if(count<0)unknown++;else pending+=count;}
      last=Math.max(last,ok);
      rows.append("\n\n").append(label).append("\n").append(connected?"Terhubung":seen==0?"Menunggu kabar":"Tidak terhubung");
      if(connected&&waiting)rows.append(" · menunggu keranjang kosong");
      rows.append("\nSinkron terakhir · ").append(when(ok));
      if(!client)rows.append("\nLaporan terakhir · ").append(when(seen));
      rows.append(client?"\nAntrean lokal · ":"\nAntrean dilaporkan · ").append(count<0?"belum diketahui":count+" transaksi");
    }
    String status=!enabled?(client?"Belum terhubung":"Mode mandiri"):!AutoSync.running?"Layanan tidak aktif":
      ids.size()==1?only+" · "+(live==1?"Terhubung":"Tidak terhubung"):live+"/"+ids.size()+" HP terhubung";
    boolean good=enabled&&live==ids.size()&&live>0&&pending==0&&unknown==0;
    String queue=client?pending+" tertunda":unknown>0?pending+" tertunda + "+unknown+" HP belum melapor":pending+" tertunda (laporan)";
    String summary=status+"   ›\n"+(!enabled&&!client?"Ketuk untuk melihat status Wi-Fi":"Sinkron · "+when(last)+"   /   "+queue);
    strip.setTextColor(good?Kasir.GREEN:enabled||pending>0?0xff854500:Kasir.MUTED);
    strip.setBackgroundColor(good?0xffdef6ee:enabled||pending>0?0xfffff1d8:0xffe9eef5);
    if(!enabled&&!client)summary="Mode mandiri   ·   Status Wi-Fi   ›";
    if(!summary.contentEquals(strip.getText()))strip.setText(summary);
    if(details!=null){
      String id=prefs.getString("device","");
      String self=name(prefs)+(client?" · HP tambahan "+id.substring(0,Math.min(5,id.length())).toUpperCase(Locale.ROOT):" · HP utama");
      String info=self+"\n"+(enabled?prefs.getString("status","Menunggu sambungan"):"Sinkronisasi belum aktif. Pemilik dapat memasangkan HP melalui Toko → Sinkronisasi Wi-Fi.")+
        (client?"\nAntrean lokal · "+pending+" transaksi":"")+rows+
        (enabled?"\n\nTerhubung berarti ada kabar dalam 90 detik terakhir. "+(client?"Antrean dihitung di HP ini.":"Jumlah dari HP lain mengikuti laporan terakhir dan bisa berubah saat offline."):"");
      if(!info.contentEquals(details.getText()))details.setText(info);
    }
  }
  void show(){
    if(!app.logged||app.busy)return;
    ScrollView scroll=new ScrollView(app);details=new TextView(app);details.setTextSize(16);details.setTextColor(Kasir.INK);
    int pad=app.dp(22);details.setPadding(pad,pad,pad,pad);scroll.addView(details);
    dialog=new AlertDialog.Builder(app).setTitle("Status sinkronisasi").setView(scroll).setPositiveButton("Tutup",null).create();
    if(app.store.owner()&&!app.store.satellite())dialog.setButton(AlertDialog.BUTTON_NEUTRAL,"Riwayat",(d,i)->app.safe(()->new SyncHistory(app).list()));
    dialog.setOnDismissListener(d->{dialog=null;details=null;});
    update();dialog.show();
  }
  void close(){strip.removeCallbacks(tick);if(dialog!=null)dialog.dismiss();}
}
