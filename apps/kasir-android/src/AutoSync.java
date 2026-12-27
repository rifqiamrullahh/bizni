package id.bizni.kasir;

import android.app.*;
import android.content.*;
import android.net.*;
import android.os.IBinder;
import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import static id.bizni.kasir.Store.require;

public final class AutoSync extends Service {
  static volatile boolean running;
  static final int PORT=42716;
  static final String CHANNEL="bizni_wifi";
  static final byte[] QUERY="Bizni-v1-find".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
  static final byte[] ANSWER="Bizni-v1".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
  static SharedPreferences prefs(Context c){return c.getSharedPreferences("bizni_wifi",MODE_PRIVATE);}
  static void start(Context c){
    if(prefs(c).getBoolean("enabled",false)&&License.active(c)){
      try{c.startForegroundService(new Intent(c,AutoSync.class));}
      catch(RuntimeException e){prefs(c).edit().putString("status","Buka ulang aplikasi untuk memulai layanan").apply();}
    }
  }
  static void disable(Context c){
    prefs(c).edit().clear().apply();SyncAlerts.cancelAll(c);c.stopService(new Intent(c,AutoSync.class));
  }
  SharedPreferences p;
  final ScheduledExecutorService workers=Executors.newScheduledThreadPool(4);
  volatile boolean closing;
  volatile Socket active;
  volatile ServerSocket server;
  volatile DatagramSocket discovery;
  volatile long next;
  String status="";
  public IBinder onBind(Intent intent){return null;}
  Notification notice(String state){
    PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,Kasir.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
    return new Notification.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.stat_notify_sync)
      .setContentTitle("Bizni · Wi-Fi otomatis").setContentText(state).setOnlyAlertOnce(true).setContentIntent(open).setOngoing(true).build();
  }
  void state(String msg){
    if(closing||msg.equals(status))return;
    status=msg;p.edit().putString("status",msg).apply();
    getSystemService(NotificationManager.class).notify(516,notice(msg));
  }
  public void onCreate(){
    super.onCreate();p=prefs(this);
    getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL,"Sinkronisasi lokal",NotificationManager.IMPORTANCE_LOW));
    startForeground(516,notice("Mencari jaringan Wi-Fi"));
    if(!License.active(this)){closing=true;stopSelf();return;}
    running=true;
    workers.execute(this::loop);
    workers.execute(this::advertise);
    if(!p.contains("device")){
      SyncAlerts alerts=new SyncAlerts(this,p);
      workers.scheduleWithFixedDelay(()->{
        try{if(enabled()){
          long now=System.currentTimeMillis();
          alerts.check(now);
          try(Store audit=new Store(this)){
            if(audit.number("SELECT count(*) FROM tills WHERE online=1 AND seen<=?",""+(now-SyncStatus.FRESH))>0)
              SyncHistory.expire(audit,now);
          }
        }}
        catch(RuntimeException e){android.util.Log.w("Bizni","Pemeriksaan notifikasi gagal",e);}
      },1,10,TimeUnit.SECONDS);
    }
  }
  public int onStartCommand(Intent i,int flags,int id){
    if(!enabled()){stopSelf(id);return START_NOT_STICKY;}
    return START_STICKY;
  }
  boolean enabled(){return !closing&&p.getBoolean("enabled",false);}
  static void close(Closeable c){if(c!=null)try{c.close();}catch(Exception ignored){}}
  public void onDestroy(){
    running=false;closing=true;close(active);close(server);close(discovery);workers.shutdownNow();super.onDestroy();
  }
  static void pause(long ms){try{Thread.sleep(ms);}catch(InterruptedException e){Thread.currentThread().interrupt();}}
  InetAddress wifi()throws Exception{
    ConnectivityManager cm=getSystemService(ConnectivityManager.class);
    for(Network n:cm.getAllNetworks()){
      NetworkCapabilities caps=cm.getNetworkCapabilities(n);
      LinkProperties props=cm.getLinkProperties(n);
      if(caps==null||props==null||!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI))continue;
      for(LinkAddress a:props.getLinkAddresses()){
        InetAddress ip=a.getAddress();
        if(ip instanceof Inet4Address&&ip.isSiteLocalAddress())return ip;
      }
    }
    throw new IOException();
  }
  static boolean same(InetAddress mine,InetAddress other){
    try{return other.isSiteLocalAddress()&&mine.equals(Lan.local(other));}catch(Exception e){return false;}
  }
  void advertise(){
    while(enabled()&&!p.contains("device")){
      try{
        InetAddress mine=wifi();
        try(DatagramSocket s=new DatagramSocket(PORT)){
          discovery=s;s.setSoTimeout(4000);
          while(enabled()&&mine.equals(wifi())){
            DatagramPacket packet=new DatagramPacket(new byte[64],64);
            try{s.receive(packet);}catch(SocketTimeoutException e){continue;}
            if(same(mine,packet.getAddress())&&Arrays.equals(QUERY,Arrays.copyOf(packet.getData(),packet.getLength())))
              s.send(new DatagramPacket(ANSWER,ANSWER.length,packet.getSocketAddress()));
          }
        }
      }catch(Exception e){pause(3000);}
    }
  }
  Set<InetAddress> find(InetAddress mine)throws Exception{
    Set<InetAddress> hosts=new LinkedHashSet<>();
    try{InetAddress saved=Lan.address(p.getString("ip",""));if(same(mine,saved))hosts.add(saved);}catch(Exception ignored){}
    try(DatagramSocket s=new DatagramSocket(0,mine)){
      discovery=s;s.setBroadcast(true);s.setSoTimeout(1000);
      for(InterfaceAddress a:NetworkInterface.getByInetAddress(mine).getInterfaceAddresses())
        if(a.getAddress().equals(mine)&&a.getBroadcast()!=null)s.send(new DatagramPacket(QUERY,QUERY.length,a.getBroadcast(),PORT));
      long end=android.os.SystemClock.elapsedRealtime()+1100;
      while(enabled()&&hosts.size()<10&&android.os.SystemClock.elapsedRealtime()<end){
        DatagramPacket packet=new DatagramPacket(new byte[64],64);s.receive(packet);
        if(packet.getPort()==PORT&&same(mine,packet.getAddress())&&Arrays.equals(ANSWER,Arrays.copyOf(packet.getData(),packet.getLength())))hosts.add(packet.getAddress());
      }
    }catch(IOException ignored){}
    return hosts;
  }
  static void exchange(Store db,Socket socket,SharedPreferences prefs)throws Exception{
    db.linkedWorker=true;
    try{
      require(db.group().equals(prefs.getString("group",""))&&prefs.getBoolean("enabled",false),"Pasangkan kembali.");
      socket.setSoTimeout(5000);
      if(db.satellite()){
        new DataOutputStream(socket.getOutputStream()).writeUTF(prefs.getString("device",""));
        Lan.join(db,socket,prefs.getString("secret",""),prefs,true);
      }else{
        String id=new DataInputStream(socket.getInputStream()).readUTF();
        String key=prefs.getString("peer."+id,"");
        require(key.length()==32,"HP tidak dikenal.");
        Lan.serve(db,socket,key,prefs,id);
      }
    }finally{db.linkedWorker=false;}
  }
  void sync(Store db,Socket s)throws Exception{
    active=s;
    ScheduledFuture<?> timer=workers.schedule(()->close(s),70,TimeUnit.SECONDS);
    try{
      if(!enabled())return;
      state("Menyelaraskan data toko");
      exchange(db,s,p);
      if(db.number("SELECT count(*) FROM cart")>0||db.satellite()&&p.getBoolean("report.main.waiting",false)){
        state("Terhubung · menunggu keranjang kosong");return;
      }
      state("Terhubung · data tersimpan");
      sendBroadcast(new Intent("id.bizni.kasir.REFRESH").setPackage(getPackageName()));
    }finally{timer.cancel(false);active=null;}
  }
  void host(Store db,InetAddress mine)throws Exception{
    try(ServerSocket listener=new ServerSocket()){
      server=listener;listener.setReuseAddress(true);listener.bind(new InetSocketAddress(mine,PORT),4);
      listener.setSoTimeout(4000);state("Siap menerima HP terpasang");
      while(enabled()&&mine.equals(wifi())){
        try(Socket s=listener.accept()){
          if(same(mine,s.getInetAddress()))sync(db,s);
        }catch(SocketTimeoutException ignored){}catch(Exception e){state("Menunggu sambungan ulang");pause(300);}
      }
    }
  }
  void client(Store db,InetAddress mine)throws Exception{
    boolean waiting=db.number("SELECT count(*) FROM cart")>0;
    if((waiting||db.pending()==0&&!p.getBoolean("report.main.waiting",false))&&android.os.SystemClock.elapsedRealtime()<next)return;
    for(InetAddress addr:find(mine)){
      if(!enabled())return;
      try(Socket s=new Socket()){
        s.bind(new InetSocketAddress(mine,0));s.connect(new InetSocketAddress(addr,PORT),2000);
        sync(db,s);p.edit().putString("ip",addr.getHostAddress()).apply();
        next=android.os.SystemClock.elapsedRealtime()+30000;return;
      }catch(Exception ignored){}
    }
    state("Mencari HP utama · antrean "+db.pending());
  }
  void loop(){
    try(Store db=new Store(this)){
      while(enabled()){
        if(!db.group().equals(p.getString("group",""))){disable(this);return;}
        try{
          InetAddress mine=wifi();
          if(db.satellite())client(db,mine);else host(db,mine);
        }catch(Exception e){next=0;state("Menunggu Wi-Fi lokal");}
        pause(5000);
      }
    }finally{stopSelf();}
  }
}
