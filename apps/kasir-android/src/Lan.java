package id.bizni.kasir;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.io.*;
import java.net.*;
import java.util.*;
import org.json.*;
import static id.bizni.kasir.Store.require;

/** A foreground, one-client session. Both sides must be unlocked by their owners. */
final class Lan {
  static final int PORT=42715;
  static String nonce(){return UUID.randomUUID().toString();}
  static String code(){
    StringBuilder s=new StringBuilder();
    for(byte b:Store.random(16))s.append("ABCDEFGHJKLMNPQRSTUVWXYZ23456789".charAt(b&31));
    return s.toString();
  }
  static InetAddress address(String text)throws Exception{
    require(text.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}"),"Masukkan alamat IPv4 lokal.");
    InetAddress ip=InetAddress.getByName(text);
    require(ip instanceof Inet4Address&&ip.isSiteLocalAddress(),"Gunakan alamat Wi-Fi privat.");
    return ip;
  }
  static InetAddress local(InetAddress target)throws Exception{
    for(NetworkInterface nic:Collections.list(NetworkInterface.getNetworkInterfaces())){
      if(!nic.isUp()||nic.isLoopback()||nic.isPointToPoint())continue;
      String name=nic.getName();
      if(!name.matches("(wlan|wifi|ap|swlan|softap|eth|br).*"))continue;
      for(InterfaceAddress a:nic.getInterfaceAddresses()){
        InetAddress ip=a.getAddress();
        if(!(ip instanceof Inet4Address)||!ip.isSiteLocalAddress())continue;
        int prefix=a.getNetworkPrefixLength();
        if(target==null)return ip;
        byte[] x=ip.getAddress(),y=target.getAddress();
        boolean match=prefix>=8&&prefix<=30&&!ip.equals(target);
        for(int i=0;i<prefix&&match;i++)if(((x[i/8]^y[i/8])&(128>>(i%8)))!=0)match=false;
        if(match)return ip;
      }
    }
    throw new IllegalArgumentException("Sambungkan kedua HP ke Wi-Fi atau hotspot yang sama.");
  }
  static void write(Socket s,byte[] packet)throws IOException{
    DataOutputStream out=new DataOutputStream(s.getOutputStream());
    out.writeInt(packet.length);out.write(packet);out.flush();
  }
  static JSONObject read(Socket s,String key)throws Exception{
    DataInputStream in=new DataInputStream(s.getInputStream());
    int count=in.readInt();require(count>44&&count<=16000028,"Paket tidak valid.");
    byte[] packet=new byte[count];in.readFully(packet);return Store.open(packet,key);
  }
  static void ready(Store db){
    db.permit(db.owner()||db.linkedWorker);
    require(db.number("SELECT count(*) FROM cart")==0,"Selesaikan keranjang dahulu.");
  }
  static JSONObject request(Store db,String group,String challenge,String reply)throws Exception{
    ready(db);
    require(db.satellite()?db.group().equals(group):db.empty(),"Toko berbeda atau HP tambahan sudah berisi data.");
    JSONArray orders=queued(db);
    require(orders.length()==db.pending(),"Antrean tidak lengkap.");
    return new JSONObject().put("challenge",challenge).put("reply",reply).put("group",group).put("sales",orders);
  }
  static JSONArray queued(Store db)throws Exception{
    JSONArray orders=new JSONArray();
    try(Cursor x=db.query("SELECT s.id,s.token,s.at,s.discount,s.tax,s.total,s.paid,s.method,s.note,s.branch,d.customer,d.operator,s.bank FROM sales s JOIN outgoing o ON s.token=o.token JOIN detail d ON d.sale=s.id WHERE s.void_at IS NULL ORDER BY s.id")){
      while(x.moveToNext()){
        JSONArray items=new JSONArray();
        try(Cursor r=db.query("SELECT product,name,sku,qty,price,cost,cut FROM items WHERE sale=? ORDER BY id",x.getString(0))){
          while(r.moveToNext())items.put(new JSONArray().put(r.getLong(0)).put(r.getString(1)).put(r.getString(2)).put(r.getLong(3)).put(r.getLong(4)).put(r.getLong(5)).put(r.getLong(6)));
        }
        orders.put(new JSONObject().put("token",x.getString(1)).put("at",x.getLong(2)).put("discount",x.getLong(3)).put("tax",x.getLong(4)).put("total",x.getLong(5)).put("paid",x.getLong(6)).put("method",x.getString(7)).put("note",x.getString(8)).put("branch",x.getLong(9)).put("customer",x.getLong(10)).put("operator",x.getString(11)).put("bank",x.getLong(12)).put("items",items));
      }
    }
    return orders;
  }
  static boolean accept(Store db,JSONObject sale)throws Exception{
    String token=sale.getString("token"),method=sale.getString("method");
    require(UUID.fromString(token).toString().equals(token),"ID tidak valid.");
    if(db.number("SELECT count(*) FROM sales WHERE token=?",token)>0)return false;
    long site=sale.getLong("branch"),customer=sale.getLong("customer"),at=sale.getLong("at");
    require(db.number("SELECT count(*) FROM branches WHERE id=?",""+site)==1,"Cabang tidak ditemukan.");
    require(customer==0||db.number("SELECT count(*) FROM parties WHERE id=? AND kind='Pelanggan'",""+customer)==1,"Pelanggan tidak ditemukan.");
    require(Arrays.asList(Store.METHODS).contains(method)&&(!method.equals("Piutang")||customer>0),"Metode tidak valid.");
    long sub=0,discount=sale.getLong("discount"),tax=sale.getLong("tax"),total=sale.getLong("total"),paid=sale.getLong("paid");
    JSONArray items=sale.getJSONArray("items");
    for(int j=0;j<items.length();j++){
      JSONArray item=items.getJSONArray(j);long qty=item.getLong(3),price=item.getLong(4),cost=item.getLong(5);
      require(qty>0&&qty<=1000000&&price>0&&price<=1000000000&&cost>=0&&cost<=1000000000,"Baris nota tidak valid.");
      require(item.optLong(6,0)>=0&&item.optLong(6,0)<=1000000000-price,"Diskon tidak valid.");
      sub=Math.addExact(sub,Math.multiplyExact(qty,price));
    }
    require(sub>0&&discount>=0&&discount<=sub&&tax>=0&&tax<=sub-discount&&Math.addExact(sub-discount,tax)==total&&paid>=total,"Total tidak cocok.");
    long bank=sale.optLong("bank",0);Store.validateBank(method,total,bank);
    db.sql("INSERT INTO sales(token,at,subtotal,discount,tax,total,paid,method,note) VALUES(?,?,?,?,?,?,?,?,?)",token,at,sub,discount,tax,total,paid,method,sale.getString("note"));
    long id=db.number("SELECT last_insert_rowid()");
    db.sql("UPDATE sales SET branch=?,bank=? WHERE id=?",site,bank,id);
    db.sql("INSERT INTO detail VALUES(?,?,?)",id,customer==0?null:customer,sale.getString("operator"));
    String receipt="HP-"+token.replace("-","").substring(0,16).toUpperCase(Locale.ROOT);
    db.sql("INSERT INTO references_lan VALUES(?,?)",token,receipt);
    for(int j=0;j<items.length();j++){
      JSONArray item=items.getJSONArray(j);long product=item.getLong(0),units=item.getLong(3);
      db.sql("INSERT INTO items(sale,product,name,sku,qty,price,cost,cut) VALUES(?,?,?,?,?,?,?,?)",id,product,item.getString(1),item.getString(2),units,item.getLong(4),item.getLong(5),item.optLong(6,0));
      if(site==db.branch())db.sql("UPDATE products SET stock=stock-? WHERE id=?",units,product);
      else{
        db.sql("INSERT OR IGNORE INTO bins VALUES(?,?,0)",site,product);
        db.sql("UPDATE bins SET units=units-? WHERE branch=? AND product=?",units,site,product);
      }
      db.sql("INSERT INTO moves(product,at,qty,reason) VALUES(?,?,?,?)",product,at,-units,"Wi-Fi · "+receipt);
      db.sql("UPDATE moves SET branch=? WHERE id=last_insert_rowid()",site);
    }
    return true;
  }
  static byte[] merge(Store db,JSONObject req,String challenge,String key)throws Exception{
    ready(db);require(!db.satellite()&&db.group().equals(req.getString("group"))&&challenge.equals(req.getString("challenge")),"Sesi tidak cocok.");
    SQLiteDatabase sql=db.db();sql.beginTransaction();
    try{
      ready(db);
      JSONArray orders=req.getJSONArray("sales");int n=0;
      for(int i=0;i<orders.length();i++)if(accept(db,orders.getJSONObject(i)))n++;
      boolean unchanged=orders.length()==0&&db.revision().equals(req.optString("received",""));
      JSONObject doc=unchanged?new JSONObject().put("unchanged",true):db.snapshot();
      doc.put("revision",db.revision()).put("reply",req.getString("reply")).put("added",n);
      byte[] bytes=Store.seal(doc,key);
      db.sql("UPDATE network SET synced=?",System.currentTimeMillis());
      sql.setTransactionSuccessful();return bytes;
    }finally{sql.endTransaction();}
  }
  static void install(Store db,JSONObject doc,String group,String reply)throws Exception{
    ready(db);
    require(reply.equals(doc.getString("reply"))&&group.equals(doc.getString("group"))&&!doc.getBoolean("replica"),"Respons tidak sesuai.");
    Set<String> tokens=new HashSet<>();JSONArray sales=doc.getJSONArray("sales");
    for(int i=0;i<sales.length();i++)tokens.add(sales.getJSONArray(i).getString(1));
    try(Cursor x=db.query("SELECT token FROM sales")){
      while(x.moveToNext())require(tokens.contains(x.getString(0)),"Riwayat HP utama tidak lengkap. Data lokal dipertahankan.");
    }
    db.importDoc(doc,true);
  }
  static long oldestAge(Store db){
    long first=db.number("SELECT coalesce(min(at),0) FROM outgoing JOIN sales USING(token)");
    return first>0?Math.max(0,System.currentTimeMillis()-first):0;
  }
  static void serve(Store db,Socket socket,String code)throws Exception{serve(db,socket,code,null);}
  static void serve(Store db,Socket socket,String code,android.content.SharedPreferences pairing)throws Exception{
    serve(db,socket,code,pairing,null);
  }
  static void serve(Store db,Socket socket,String code,android.content.SharedPreferences prefs,String pairedId)throws Exception{
    android.content.SharedPreferences pairing=pairedId==null?prefs:null;
    db.permit(db.owner()||db.linkedWorker);
    require(!db.satellite(),"Hanya HP utama dapat menerima.");
    socket.setSoTimeout(30000);String challenge=nonce();
    JSONObject hello=new JSONObject().put("challenge",challenge).put("group",db.group());
    hello.put("tiers",true).put("split",true).put("history",true).put("label",SyncStatus.name(prefs)).put("occupied",db.number("SELECT count(*) FROM cart")>0);
    String device=pairedId==null?nonce():pairedId,secret=code()+code();
    if(pairing!=null)hello.put("device",device).put("secret",secret);
    write(socket,Store.seal(hello,code));
    JSONObject request=read(socket,code);
    require(challenge.equals(request.getString("challenge"))&&db.group().equals(request.getString("group")),"Sesi tidak cocok.");
    String label=request.optString("label","HP tambahan");
    if(pairedId!=null&&request.optBoolean("pulse")){
      SyncHistory.report(db,device,label,System.currentTimeMillis(),request.optLong("pending",-1),request.optJSONArray("queue"),false);
      SyncStatus.record(prefs,device,label,request.optLong("pending",-1),false,request.optLong("age",-1));
      write(socket,Store.seal(new JSONObject().put("pulse",request.getString("reply")),code));
      return;
    }
    if(pairedId!=null)SyncHistory.report(db,device,label,System.currentTimeMillis(),request.getJSONArray("sales").length(),request.getJSONArray("sales"),false);
    if(pairedId!=null&&request.getJSONArray("sales").length()>0)
      SyncStatus.record(prefs,device,label,request.getJSONArray("sales").length(),false,request.optLong("age",-1));
    byte[] packet=merge(db,request,challenge,code);
    if(pairing!=null&&request.optBoolean("pair"))pairing.edit().putString("peer."+device,secret).putString("group",db.group()).putBoolean("enabled",true).commit();
    write(socket,packet);
    JSONObject ack=read(socket,code);
    require(request.getString("reply").equals(ack.getString("saved")),"Konfirmasi belum diterima.");
    if(pairedId!=null||request.optBoolean("pair"))
      SyncHistory.report(db,device,label,System.currentTimeMillis(),ack.optLong("pending",-1),ack.optJSONArray("queue"),true);
    SyncStatus.record(prefs,device,label,ack.optLong("pending",-1),true,ack.optLong("age",-1));
  }
  static void join(Store db,Socket socket,String code)throws Exception{join(db,socket,code,null);}
  static void join(Store db,Socket socket,String code,android.content.SharedPreferences pairing)throws Exception{
    join(db,socket,code,pairing,false);
  }
  static void join(Store db,Socket socket,String code,android.content.SharedPreferences prefs,boolean automatic)throws Exception{
    android.content.SharedPreferences pairing=automatic?null:prefs;
    socket.setSoTimeout(30000);String reply=nonce();
    JSONObject hello=read(socket,code);String group=hello.getString("group");
    require(hello.optBoolean("tiers"),"Perbarui aplikasi HP utama ke 0.9.0.");
    String host=hello.optString("label","HP utama");
    if(automatic&&hello.has("occupied")&&(hello.getBoolean("occupied")||db.number("SELECT count(*) FROM cart")>0)){
      require(db.group().equals(group),"Identitas toko berbeda.");
      JSONObject pulse=new JSONObject().put("pulse",true).put("group",group).put("challenge",hello.getString("challenge"))
        .put("reply",reply).put("pending",db.pending()).put("age",oldestAge(db)).put("label",SyncStatus.name(prefs));
      if(hello.optBoolean("history")){
        JSONArray queue=queued(db);
        pulse.put("queue",queue).put("pending",queue.length());
      }
      write(socket,Store.seal(pulse,code));
      require(reply.equals(read(socket,code).getString("pulse")),"Respons tidak sesuai.");
      SyncStatus.record(prefs,"main",host,db.pending(),false);
      return;
    }
    String revision=db.revision();
    JSONObject req=request(db,group,hello.getString("challenge"),reply);
    boolean pair=pairing!=null&&hello.has("secret");
    if(db.linkedWorker)req.put("received",db.received());
    write(socket,Store.seal(req.put("pair",pair).put("age",oldestAge(db)).put("label",SyncStatus.name(prefs)),code));
    JSONObject doc=read(socket,code);
    SQLiteDatabase sql=db.db();sql.beginTransaction();
    try{
      require(reply.equals(doc.getString("reply"))&&revision.equals(db.revision()),"Ada perubahan lokal. Coba lagi.");
      if(!doc.optBoolean("unchanged"))install(db,doc,group,reply);
      else db.sql("UPDATE network SET synced=?",System.currentTimeMillis());
      sql.setTransactionSuccessful();
    }finally{sql.endTransaction();}
    if(pair)pairing.edit().putString("device",hello.getString("device")).putString("secret",hello.getString("secret")).putString("group",group).putBoolean("enabled",true).commit();
    SyncStatus.record(prefs,"main",host,db.pending(),true);
    JSONObject ack=new JSONObject().put("saved",reply).put("pending",db.pending()).put("age",oldestAge(db));
    if(hello.optBoolean("history")&&db.pending()>0){
      JSONArray queue=queued(db);ack.put("queue",queue).put("pending",queue.length());
    }
    write(socket,Store.seal(ack,code));
  }
  android.content.SharedPreferences pairing;
  volatile ServerSocket listener;
  volatile Socket peer;
  volatile boolean cancelled;
  final java.util.Timer timer=new java.util.Timer(true);
  void stop(){
    cancelled=true;
    try{if(listener!=null)listener.close();}catch(IOException ignored){}
    try{if(peer!=null)peer.close();}catch(IOException ignored){}
  }
  void run(Store db,boolean host,String address,String code)throws Exception{
    ready(db);
    try{

      timer.schedule(new java.util.TimerTask(){public void run(){stop();}},host?160000:70000);
      InetAddress ip=address(address);
      if(host){
        listener=new ServerSocket();listener.setReuseAddress(true);listener.bind(new InetSocketAddress(ip,PORT),1);
        listener.setSoTimeout(90000);if(cancelled)return;
        peer=listener.accept();
        require(peer.getInetAddress().isSiteLocalAddress()&&ip.equals(local(peer.getInetAddress())),"HP harus berada di jaringan yang sama.");
        if(!cancelled)serve(db,peer,code,pairing);
      }else{
        peer=new Socket();peer.bind(new InetSocketAddress(local(ip),0));if(cancelled)return;
        peer.connect(new InetSocketAddress(ip,PORT),7000);join(db,peer,code,pairing);
      }
    }catch(IllegalArgumentException e){throw e;}
    catch(Exception e){throw new IllegalArgumentException(cancelled?"Sesi dihentikan.":"Koneksi gagal atau kode salah. Periksa Wi-Fi lalu ulangi dengan kode baru. Transaksi yang sudah masuk tidak digandakan.");}
    finally{timer.cancel();try{if(listener!=null)listener.close();}finally{if(peer!=null)peer.close();}}
  }
}
