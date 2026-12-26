package id.bizni.kasir;

import android.app.*;
import android.content.*;
import java.text.SimpleDateFormat;
import java.util.*;

/** Local alerts are scoped to a paired till and incident type. */
final class SyncAlerts {
  static final String CHANNEL="bizni_sync_alerts";
  static final int LOST=517,LATE=518;
  private final NotificationManager manager;
  private final Context context;
  private final SharedPreferences prefs;
  private final Map<String,String> posted=new HashMap<>();
  private final long started=System.currentTimeMillis();

  SyncAlerts(Context c,SharedPreferences p){
    context=c;prefs=p;manager=c.getSystemService(NotificationManager.class);
    NotificationChannel channel=new NotificationChannel(CHANNEL,"Peringatan kasir",NotificationManager.IMPORTANCE_HIGH);
    channel.setDescription("HP kasir terputus atau transaksi terlalu lama belum tersinkron");
    manager.createNotificationChannel(channel);
  }
  static void cancelAll(Context c){
    NotificationManager m=c.getSystemService(NotificationManager.class);
    for(android.service.notification.StatusBarNotification n:m.getActiveNotifications())
      if(CHANNEL.equals(n.getNotification().getChannelId()))m.cancel(n.getTag(),n.getId());
  }
  static boolean overdue(long count,long since,long now,int minutes){
    return count>0&&since>0&&now-since>=minutes*60000L;
  }
  void check(long now){
    if(!prefs.getBoolean("enabled",false)||prefs.contains("device"))return;
    if(!manager.areNotificationsEnabled()||manager.getNotificationChannel(CHANNEL).getImportance()==NotificationManager.IMPORTANCE_NONE){
      posted.clear();return;
    }
    int minutes=prefs.getInt("delayMinutes",5);
    for(String key:prefs.getAll().keySet()){
      if(!key.startsWith("peer."))continue;
      String id=key.substring(5),r="report."+id+".";
      String label=prefs.getString(r+"name","HP kasir")+" · "+id.substring(0,Math.min(5,id.length())).toUpperCase(Locale.ROOT);
      long seen=prefs.getLong(r+"seen",0),count=prefs.getLong(r+"count",-1);
      long since=prefs.getLong(r+"since",seen);
      boolean offline=now-(seen>0?seen:started)>=SyncStatus.FRESH;
      String stamp=seen==0?"Belum ada laporan":"Kabar terakhir "+new SimpleDateFormat("dd MMM HH:mm",new Locale("id","ID")).format(new Date(seen));
      show(id,LOST,offline,label+" terputus",stamp+". Periksa Wi-Fi dan daya HP kasir.");
      show(id,LATE,overdue(count,since,now,minutes),label+" · "+count+" transaksi tertunda",
        "Laporan terakhir menunjukkan "+count+" transaksi menunggu. Antrean tertua mencapai batas "+minutes+" menit. "+stamp+".");
    }
  }
  private void show(String tag,int type,boolean active,String title,String body){
    String k=tag+"."+type;
    if(!active){
      if(!"".equals(posted.put(k,"")))manager.cancel(tag,type);
      return;
    }
    // The minute of the latest heartbeat must not cause repeat notifications.
    String fingerprint=title+(type==LATE?prefs.getInt("delayMinutes",5):0);
    if(fingerprint.equals(posted.get(k)))return;
    PendingIntent open=PendingIntent.getActivity(context,0,new Intent(context,Kasir.class)
      .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP),PendingIntent.FLAG_IMMUTABLE);
    Notification n=new Notification.Builder(context,CHANNEL).setSmallIcon(android.R.drawable.stat_notify_error)
      .setContentTitle(title).setContentText(body).setStyle(new Notification.BigTextStyle().bigText(body))
      .setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(open).setAutoCancel(true)
      .setOnlyAlertOnce(true).setCategory(Notification.CATEGORY_STATUS).build();
    manager.notify(tag,type,n);posted.put(k,fingerprint);
  }
}
