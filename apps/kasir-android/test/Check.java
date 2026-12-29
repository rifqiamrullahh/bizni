package id.bizni.kasir;
import android.app.Instrumentation;
import android.content.Intent;
import android.os.Bundle;
import android.view.*;
import android.widget.*;
import java.util.concurrent.atomic.AtomicReference;

public class Check extends Instrumentation {
  Kasir app;String phase;
  public void onCreate(Bundle args){super.onCreate(args);phase=args.getString("phase");start();}
  static void check(boolean value,String detail){if(!value)throw new AssertionError(detail);}
  void ui(Runnable task){
    AtomicReference<Throwable> problem=new AtomicReference<>();
    runOnMainSync(()->{try{task.run();}catch(Throwable e){problem.set(e);}});
    if(problem.get()!=null)throw new AssertionError(problem.get());
  }
  void waitScreen(String name)throws Exception{
    for(int i=0;i<300;i++){
      boolean[] ok={false};ui(()->ok[0]=!app.busy&&app.screen.equals(name));
      if(ok[0])return;Thread.sleep(100);
    }
    throw new AssertionError("Expected "+name+", got "+app.screen+" "+app.alert.getText());
  }
  Button find(View v,String prefix){
    if(v instanceof Button&&((Button)v).getText().toString().startsWith(prefix))return (Button)v;
    if(v instanceof ViewGroup){ViewGroup group=(ViewGroup)v;for(int i=0;i<group.getChildCount();i++){Button b=find(group.getChildAt(i),prefix);if(b!=null)return b;}}
    return null;
  }
  void click(String s){Button b=find(app.shell,s);check(b!=null&&b.isEnabled(),"Missing "+s+" in "+app.screen);b.performClick();}
  void field(String name,String value){((EditText)app.shell.findViewWithTag(name)).setText(value);}
  void login()throws Exception{
    waitScreen("Masuk ke toko");ui(()->{field("Nama pengguna","pemilik");field("PIN 6 angka","456789");click("Masuk");});waitScreen("Beranda");ui(()->click("Kasir"));waitScreen("Kasir");
  }
  static void reject(Runnable r){
    try{r.run();}catch(IllegalArgumentException ok){return;}
    throw new AssertionError("Invalid operation accepted");
  }
  void retail9()throws Exception{
    try(Store s=new Store(getTargetContext(),null);Store copy=new Store(getTargetContext(),null)){
      s.setup("Toko","owner","123456");
      s.saveProduct(0,"A","Batik",10000,2000,0,5,3,9000,8000);
      s.saveProduct(0,"B","Kain",30000,1000,1,2,2,20000,25000);
      long vendor=s.party("Supplier","Grosir",""),buyer=s.party("Pelanggan","Ani","");
      s.membership(buyer,true);
      Store.Line first=new Store.Line("A",100,4000),second=new Store.Line("B",2,10000);
      reject(()->s.receive(1,vendor,java.util.Arrays.asList(first,new Store.Line("Z",1,1)),"F1",null));
      check(s.number("SELECT count(*) FROM purchases")==0&&s.number("SELECT stock FROM products WHERE id=1")==0,"rollback invoice");
      s.receive(1,vendor,java.util.Arrays.asList(first,second),"F1","Besok");
      reject(()->s.receive(1,vendor,java.util.Arrays.asList(first,second),"f1","Besok"));
      check(s.number("SELECT count(DISTINCT batch) FROM purchases")==1&&s.number("SELECT stock FROM products WHERE id=1")==100,"100 units");
      reject(()->s.payInvoice(1,420001));check(s.number("SELECT count(*) FROM payouts")==0,"rollback payout");
      s.payInvoice(1,405000);check(s.number("SELECT sum(due) FROM debts")==15000,"allocate invoice");
      s.openShift(0);s.quantity(1,2);
      check(s.subtotal()==20000&&s.subtotal(buyer)==16000,"member price");
      s.quantity(2,2);check(s.subtotal(buyer)==56000,"cheaper bulk");
      s.quantity(2,0);s.quantity(1,3);check(s.subtotal()==27000,"bulk at threshold");
      s.discountItem(1,500);s.checkout(s.token(),0,10,25000,"Tunai","",buyer);
      s.returnSale(1,1,"Retur");
      s.sql("INSERT INTO expenses(at,note,amount) VALUES(?,?,?)",System.currentTimeMillis(),"Bensin",1000);
      s.product(1,"A","Batik",10000,6000,0);
      Profit p=new Profit(s,0,Long.MAX_VALUE);
      check(p.sales==24750&&p.returns==8250&&p.tax==1500&&p.revenue==15000&&p.cost==8000&&p.gross==7000&&p.net==6000,"historic cost and net profit");
      check(new Profit(s,0,1).net==0,"period");
      reject(()->s.countStock(1,java.util.Collections.singletonMap(1L,99L),"Tes",java.util.Collections.singletonMap(1L,100L)));
      check(s.number("SELECT stock FROM products WHERE id=1")==98,"stale count rejected");
      copy.setup("Backup","owner","123456");copy.restore(s.backup("password9"),"password9");
      check(copy.number("SELECT bulk_qty FROM products WHERE id=1")==3&&copy.number("SELECT member FROM parties WHERE id=2")==1&&new Profit(copy,0,Long.MAX_VALUE).net==6000,"backup tiers and profit");
    }
  }
  void shiftTest()throws Exception{
    String file="migration-v6.sqlite";
    getTargetContext().deleteDatabase(file);
    try(Store upgraded=new Store(getTargetContext(),file)){
      try(android.database.sqlite.SQLiteDatabase old=getTargetContext().openOrCreateDatabase(file,0,null)){
        upgraded.createSchema(old,6);
        old.execSQL("INSERT INTO products VALUES(1,'SKU','Produk lama',12000,1000,8)");
        old.execSQL("INSERT INTO cart VALUES(1,2)");
        old.execSQL("INSERT INTO sales VALUES(1,'old',1,12000,0,0,12000,15000,'Tunai','',null,null,1)");
        old.execSQL("INSERT INTO items VALUES(1,1,1,'Produk lama','SKU',1,12000,1000)");
        old.setVersion(6);
      }
      check(upgraded.subtotal()==24000&&upgraded.number("SELECT total-bank FROM sales")==12000&&
        upgraded.number("SELECT price-cut FROM items")==12000&&upgraded.shift()==0,"upgrade schema v6");
      upgraded.integrity();
    }
    try(Store s=new Store(getTargetContext(),null);Store copy=new Store(getTargetContext(),null)){
      s.setup("Shift","owner","123456");
      s.product(0,"D","Batik",50000,20000,10);
      s.quantity(1,1);
      reject(()->s.checkout(s.token(),0,0,50000,"Tunai",""));
      s.openShift(100000);reject(()->s.openShift(1));
      s.discountItem(1,5000);s.quantity(1,2);
      reject(()->s.discountItem(1,50000));
      reject(()->s.closeShift(s.shift(),100000));
      s.park("Ani");
      check(s.subtotal()==0&&s.number("SELECT stock FROM products")==10,"held stock");
      s.quantity(1,1);reject(()->s.resumeCart(1));s.clear();
      copy.setup("Copy","owner","123456");copy.restore(s.backup("shift-password"),"shift-password");
      copy.resumeCart(1);check(copy.subtotal()==90000&&copy.expected(1)==100000,"restore parked shift");
      s.resumeCart(1);reject(()->s.resumeCart(1));
      String token=s.token();
      reject(()->s.checkout(token,0,0,90000,Store.MIX,"",0,90000));
      reject(()->s.checkout(token,0,0,89999,Store.MIX,"",0,30000));
      long sale=s.checkout(token,10000,10,90000,Store.MIX,"",0,30000);
      check(s.expected(1)==158000&&s.number("SELECT paid-total FROM sales")==2000,"mixed change");
      check(s.number("SELECT cut FROM items")==5000&&s.number("SELECT bank FROM sales")==30000,"breakdown");
      s.returnSale(1,1,"Rusak");
      check(s.expected(1)==114000,"cash refund");
      s.closeShift(1,113000);
      check(s.number("SELECT actual-expected FROM shifts")==-1000,"short drawer");
      reject(()->s.closeShift(1,200000));
      s.openShift(0);s.quantity(1,1);s.checkout(s.token(),0,0,50000,"Transfer","");
      check(s.expected(2)==0,"noncash");
      s.closeShift(2,500);
      check(s.number("SELECT actual-expected FROM shifts WHERE id=2")==500,"over drawer");
    }
  }
  void retail(Store s)throws Exception{
    s.addBranch("Pasar");
    s.transfer(2,"0009",40);
    reject(()->s.transfer(2,"0009",61));
    check(s.number("SELECT stock FROM products WHERE sku='0009'")==60,"source after transfer");
    s.switchBranch(2);
    check(s.number("SELECT stock FROM products WHERE sku='0009'")==40,"target after transfer");
    java.util.Map<Long,Long> counts=new java.util.LinkedHashMap<>();
    counts.put(2L,37L);counts.put(1L,2L);s.countStock(2,counts,"Tutup");
    check(s.number("SELECT sum(stock) FROM products")==39,"physical inventory");
    s.buy(1,"0009",100,8000,"TEST","Besok");
    s.settle(2,300000);reject(()->s.settle(2,500001));s.giveBack(2,2);
    check(s.number("SELECT due FROM debts")==484000,"supplier balance");
    s.openShift(0);s.quantity(2,3);reject(()->s.switchBranch(1));
    long sale=s.checkout(s.token(),1000,10,64900,"Piutang","uji",2);
    check(s.number("SELECT branch FROM sales WHERE id=?",""+sale)==2,"sale branch");
    long item=s.number("SELECT id FROM items WHERE sale=?",""+sale);
    s.collect(sale,30000);s.returnSale(item,1,"Salah warna");
    check(s.number("SELECT due FROM balances WHERE id=?",""+sale)==13267,"net credit");
    reject(()->s.cancel(sale,"bad"));reject(()->s.returnSale(item,3,"bad"));
    s.returnSale(item,2,"Kembali");
    check(s.number("SELECT sum(amount) FROM credits")==64900&&s.number("SELECT sum(cash) FROM credits")==30000,"rounding and refund");
    check(s.number("SELECT stock FROM products WHERE sku='0009'")==135,"restocked");
    byte[] backup=s.backup("offline-qa-123");
    s.close();getTargetContext().deleteDatabase("kasir.sqlite");
    Store copy=new Store(getTargetContext());copy.setup("Test","owner","123456");copy.restore(backup,"offline-qa-123");
    check(copy.branch()==2&&copy.number("SELECT due FROM debts")==484000,"branch restore");
    copy.closeShift(copy.shift(),0);copy.switchBranch(1);
    check(copy.number("SELECT stock FROM products WHERE sku='0009'")==60&&copy.number("SELECT count(*) FROM sales WHERE branch=2")==1,"isolated stock");
    copy.close();
    String[] h={"KODE_BARANG","KODE_BARCODE","NAMA","TOKO","HPP","HARGA_TOKO_1"};
    String[] data={"X","00013","Contoh","-1","0","14000.0"};
    String[] mapped=Sheets.map(java.util.Arrays.asList(h,data),Sheets.defaults(h)).get(0);
    check(mapped[0].equals("00013")&&mapped[4].equals("-1")&&mapped[2].equals("14000"),"SID mapping");
    android.graphics.Bitmap bmp=android.graphics.Bitmap.createBitmap(240,140,android.graphics.Bitmap.Config.ARGB_8888);
    Labels.draw(new android.graphics.Canvas(bmp),new android.graphics.Paint(),"Contoh","00013",new com.google.zxing.oned.Code128Writer().encode("00013"),240,140);
    int black=0;for(int col=0;col<240;col++)if(bmp.getPixel(col,40)!=0)black++;check(black>20&&black<220,"draw label");
  }
  void operations(Store s)throws Exception{
    long sup=s.party("Supplier","Grosir","012");
    s.buy(sup,"00123",100,6000,"A");
    check(s.number("SELECT stock FROM products")==99,"purchase 100");
    s.giveBack(1,2);
    reject(()->s.giveBack(1,99));
    check(s.number("SELECT stock FROM products")==97,"return");
    s.staff("tina","123456","Kasir");
    s.login("tina","123456");s.openShift(0);
    reject(()->s.adjust(1,10,"denied"));
    reject(()->s.buy(sup,"00123",1,1000,""));
    long buyer=s.party("Pelanggan","Rani","123");
    s.quantity(1,1);
    reject(()->s.checkout(s.token(),0,0,12000,"Piutang",""));
    long sale=s.checkout(s.token(),0,0,12000,"Piutang","",buyer);
    s.collect(sale,5000);
    reject(()->s.collect(sale,7001));
    check(s.number("SELECT due FROM balances")==7000,"partial");
    s.closeShift(s.shift(),5000);s.login("pemilik","456789");
    reject(()->s.cancel(sale,"has payments"));
    java.util.List<String[]> rows=Sheets.parse(new java.io.ByteArrayInputStream(Sheets.export(s)));
    check(rows.size()==1&&rows.get(0)[0].equals("00123"),"barcode text");
    rows.add(0,new String[]{"0009","Batik","20000","10000","100"});
    reject(()->Sheets.insert(s,rows));
    check(s.number("SELECT count(*) FROM products")==1,"import rollback");
    rows.remove(1);Sheets.insert(s,rows);
    check(s.number("SELECT stock FROM products WHERE sku='0009'")==100,"import stock");
    byte[] full=s.backup("offline-qa-123");
    s.close();getTargetContext().deleteDatabase("kasir.sqlite");
    Store clone=new Store(getTargetContext());clone.setup("Clone","owner","123456");
    clone.restore(full,"offline-qa-123");
    check(clone.number("SELECT due FROM balances")==7000&&clone.number("SELECT returned FROM purchases")==2,"extended restore");
    clone.collect(sale,7000);check(clone.number("SELECT due FROM balances")==0,"settled");
    retail(clone);
    com.google.zxing.common.BitMatrix matrix=new com.google.zxing.oned.Code128Writer().encode("00123",com.google.zxing.BarcodeFormat.CODE_128,480,120);
    byte[] frame=new byte[480*120];
    for(int y=0;y<120;y++)for(int x=0;x<480;x++)frame[y*480+x]=(byte)(matrix.get(x,y)?0:255);
    check("00123".equals(ScannerView.read(frame,480,120)),"camera decoding");
  }
  byte[] legacy()throws Exception{
    String data="{\"version\":1,\"store\":\"Lama\",\"negative\":0,\"products\":[[1,\"00123\",\"Kain\",12000,7000,98]],\"moves\":[],\"sales\":[[1,\"tok\",1,24000,0,0,24000,30000,\"Tunai\",\"\",null,null]],\"items\":[[1,1,1,\"Kain\",\"00123\",2,12000,7000]],\"expenses\":[],\"cart\":[]}";
    byte[] salt=Store.random(16);
    javax.crypto.Cipher cipher=javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(1,new javax.crypto.spec.SecretKeySpec(Store.derive("offline-qa-123",salt),"AES"));
    byte[] body=cipher.doFinal(data.getBytes("UTF-8"));
    return java.nio.ByteBuffer.allocate(28+body.length).put(salt).put(cipher.getIV()).put(body).array();
  }
  void connect(Store host,Store client)throws Exception{
    java.net.InetAddress addr=java.net.InetAddress.getLoopbackAddress();
    android.content.SharedPreferences hp=getTargetContext().getSharedPreferences("qaPrimary",0);
    android.content.SharedPreferences cp=getTargetContext().getSharedPreferences("qaClient",0);
    boolean paired=cp.contains("device");
    String key=Lan.code();
    try(java.net.ServerSocket listen=new java.net.ServerSocket(0,1,addr)){
      java.util.concurrent.FutureTask<Void> task=new java.util.concurrent.FutureTask<>(()->{
        try(java.net.Socket link=listen.accept()){if(paired)AutoSync.exchange(host,link,hp);else Lan.serve(host,link,key,hp);}return null;
      });
      new Thread(task).start();
      try(java.net.Socket link=new java.net.Socket(addr,listen.getLocalPort())){if(paired)AutoSync.exchange(client,link,cp);else Lan.join(client,link,key,cp);}
      task.get(20,java.util.concurrent.TimeUnit.SECONDS);
    }
  }
  boolean alertPresent(String tag,int id)throws Exception{
    android.app.NotificationManager manager=getTargetContext().getSystemService(android.app.NotificationManager.class);
    for(android.service.notification.StatusBarNotification n:manager.getActiveNotifications())
      if(tag.equals(n.getTag())&&id==n.getId())return true;
    return false;
  }
  void alertTest()throws Exception{
    android.content.Context ctx=getTargetContext();
    android.content.SharedPreferences p=ctx.getSharedPreferences("alerts-qa",0);
    String id="qa001";
    p.edit().clear().putBoolean("enabled",true).putString("peer."+id,"test").commit();
    SyncAlerts alerts=new SyncAlerts(ctx,p);
    SyncStatus.record(p,id,"Kasir 2",2,false,0);
    long now=p.getLong("report."+id+".seen",0);
    alerts.check(now+89999);Thread.sleep(250);
    check(!alertPresent(id,517)&&!alertPresent(id,518),"no premature notification");
    alerts.check(now+90000);Thread.sleep(600);
    check(alertPresent(id,517)&&!alertPresent(id,518),"lost only");
    check(!SyncAlerts.overdue(1,now,now+299999,5)&&SyncAlerts.overdue(1,now,now+300000,5),"queue boundary");
    SyncStatus.record(p,id,"Kasir 2",2,false,300001);
    alerts.check(System.currentTimeMillis());Thread.sleep(650);
    check(!alertPresent(id,517)&&alertPresent(id,518),"online but delayed");
    SyncStatus.record(p,id,"Kasir 2",0,true,0);
    alerts.check(System.currentTimeMillis());Thread.sleep(500);
    check(!alertPresent(id,517)&&!alertPresent(id,518),"cancel resolved");
    p.edit().putString("device",id).commit();
    alerts.check(now+900000);Thread.sleep(300);
    check(!alertPresent(id,517),"no alerts on satellite");
    android.util.Log.i("Bizni","Alert tests passed");
  }
  void syncTest()throws Exception{
    alertTest();
    Store h=new Store(getTargetContext(),"main-qa.db"),c=new Store(getTargetContext(),"sat-qa.db");
    android.content.SharedPreferences hp=getTargetContext().getSharedPreferences("qaPrimary",0);
    android.content.SharedPreferences cp=getTargetContext().getSharedPreferences("qaClient",0);
    cp.edit().putString("label","Kasir 2").commit();
    hp.edit().putString("label","Meja utama").commit();
    h.setup("Toko","owner","123456");c.setup("Kosong","local","654321");
    h.saveProduct(0,"0001","Kain",10000,4000,10,2,5,9000,8000);
    h.membership(h.party("Pelanggan","Member",""),true);
    connect(h,c);check(c.satellite()&&c.number("SELECT stock FROM products")==10,"paired");
    check(c.number("SELECT member_price FROM products")==8000&&c.number("SELECT member FROM parties")==1,"sync pricing");
    c.openShift(1000);h.openShift(0);c.quantity(1,3);reject(()->Lan.ready(c));String tok=c.token();
    c.checkout(tok,0,0,30000,Store.MIX,"",0,10000);
    check(c.pending()==1,"offline queued");
    String prefix="report."+cp.getString("device","")+".";
    long synced=hp.getLong(prefix+"synced",0);
    check(synced>0&&"Kasir 2".equals(hp.getString(prefix+"name",""))&&"Meja utama".equals(cp.getString("report.main.name","")),"device names");
    check(SyncStatus.recent(synced,synced+89999)&&!SyncStatus.recent(synced,synced+90000),"stale peer");
    c.quantity(1,1);connect(h,c);
    check(hp.getLong(prefix+"count",-1)==1&&hp.getLong(prefix+"synced",0)==synced&&c.pending()==1&&c.subtotal()==10000,"heartbeat preserves cart");
    String peer=cp.getString("device","");
    check(h.number("SELECT count(*) FROM unconfirmed WHERE peer=? AND token=? AND amount=30000 AND lines=? AND method='Tunai + Transfer'",peer,tok,"Kain × 3")==1,"pending receipt details");
    long last=h.number("SELECT seen FROM tills WHERE peer=?",peer);
    SyncHistory.expire(h,last+89999);
    check(h.number("SELECT count(*) FROM timeline WHERE event='Terputus'")==0,"not disconnected early");
    SyncHistory.expire(h,last+90000);SyncHistory.expire(h,last+90001);
    check(h.number("SELECT count(*) FROM timeline WHERE event='Terputus'")==1,"one disconnect");
    h.close();h.db();
    check(h.number("SELECT count(*) FROM unconfirmed")==1,"durable queue report");
    connect(h,c);
    check(h.number("SELECT count(*) FROM timeline WHERE event='Terhubung kembali'")==1,"reconnected");
    try(Store saved=new Store(getTargetContext(),null)){
      saved.setup("Uji","tester","123456");
      saved.restore(h.backup("offline-qa-123"),"offline-qa-123");
      check(saved.number("SELECT count(*) FROM timeline WHERE event='Terhubung kembali'")==1&&
        saved.number("SELECT count(*) FROM unconfirmed")==1&&saved.number("SELECT online FROM tills")==0,"sync history restore");
      check(!h.snapshot().has("timeline"),"history not shared over LAN");
    }
    c.clear();
    h.quantity(1,2);h.checkout(h.token(),0,0,20000,"Tunai","");
    String key=Lan.code(),challenge=Lan.nonce();
    org.json.JSONObject req=Lan.request(c,h.group(),challenge,"reply");
    boolean rejected=false;
    try{Lan.merge(h,req,"other",key);}catch(IllegalArgumentException expected){rejected=true;}
    check(rejected&&h.number("SELECT count(*) FROM sales")==1,"reject stale session");
    Lan.merge(h,req,challenge,key); // disconnect before the client gets the reply
    check(h.number("SELECT stock FROM products")==5&&c.pending()==1,"host commit only");
    connect(h,c);connect(h,c);
    check(c.pending()==0&&c.number("SELECT stock FROM products")==5&&h.number("SELECT count(*) FROM sales")==2,"idempotent merge");
    check(h.number("SELECT count(*) FROM unconfirmed")==0&&h.number("SELECT count(*) FROM timeline WHERE event LIKE 'Antrean selesai%'")==1,"clear after receipt");
    check(hp.getLong(prefix+"count",-1)==0&&hp.getLong(prefix+"synced",0)>synced,"queue cleared");
    check(c.number("SELECT count(*) FROM references_lan")==1,"receipt preserved");
    check(c.text("SELECT username FROM owner").equals("local"),"owner remains private");
    h.product(1,"0001","Kain baru",15000,5000,0);
    c.quantity(1,1);c.checkout(c.token(),0,0,10000,"Tunai","");
    check(h.expected(h.shift())==20000&&c.expected(c.shift())==31000&&h.number("SELECT sum(bank) FROM sales")==10000,"separate drawers after sync");
    h.closeShift(h.shift(),20000);c.closeShift(c.shift(),31000);
    h.addBranch("Cabang");h.switchBranch(2);connect(h,c);
    check(h.number("SELECT units FROM bins WHERE branch=1")==4&&c.branch()==2,"inactive branch");
    check(h.number("SELECT sum(total) FROM sales")==60000&&c.number("SELECT price FROM products")==15000,"preserve historic price");
    byte[] v3=Store.seal(h.snapshot().put("version",3),"offline-qa-123");
    Store old=new Store(getTargetContext(),"legacy-qa.db");old.setup("New","new","111111");old.restore(v3,"offline-qa-123");
    check(old.branch()==2&&old.number("SELECT count(*) FROM sales")==3,"0.4 format");
    h.logout();c.logout();
    String unchanged=c.revision();connect(h,c);
    check(unchanged.equals(c.revision()),"unchanged data not overwritten");
    getTargetContext().getSharedPreferences("qaPrimary",0).edit().clear().commit();
    boolean revoked=false;
    try{connect(h,c);}catch(Exception expected){revoked=true;}
    check(revoked&&!h.linkedWorker&&!c.linkedWorker,"revoked device");
    old.close();h.close();c.close();
  }
  void backupCheck(Store db)throws Exception{
    android.content.Context ctx=getTargetContext();
    String pass="tes-offline-123";
    check(pass.equals(DailyBackup.unwrap(DailyBackup.wrap(pass))),"keystore round trip");
    java.util.Calendar cal=java.util.Calendar.getInstance();
    cal.set(2026,11,27,21,0,0);cal.set(java.util.Calendar.MILLISECOND,0);long t=cal.getTimeInMillis();
    check(DailyBackup.due(t,t-10000,21)&&!DailyBackup.due(t+3600000,t,21)&&DailyBackup.due(t+86400000L,t,21),"daily schedule");
    DailyBackup.schedule(ctx);
    check(ctx.getSystemService(android.app.job.JobScheduler.class).getPendingJob(DailyBackup.JOB).isPersisted(),"persistent job");
    DailyBackup.stopDaily(ctx);
    byte[] bytes=Store.scheduled(ctx,pass);
    java.io.File f=new java.io.File(ctx.getCacheDir(),"test.bzk");
    android.net.Uri uri=android.net.Uri.fromFile(f);
    DailyBackup.write(ctx,uri,bytes);
    try(Store test=new Store(ctx,null)){
      test.setup("Restore","test","123456");
      byte[] bad=DailyBackup.read(ctx,uri);bad[bad.length-1]^=1;
      boolean refused=false;
      try{test.restore(bad,pass);}catch(Exception e){refused=true;}
      check(refused&&test.empty(),"damaged archive");
      org.json.JSONObject broken=Store.open(bytes,pass);
      broken.getJSONArray("timeline").put(new org.json.JSONArray().put(1));
      refused=false;
      try{test.importDoc(broken,false);}catch(Exception e){refused=true;}
      check(refused&&test.empty(),"restore rollback");
      test.restore(DailyBackup.read(ctx,uri),pass);
      check(test.number("SELECT stock FROM products")==98&&test.number("SELECT count(*) FROM sales")==1,"file restored");
    }finally{f.delete();}
    ui(()->{click("Toko");click("Backup harian");click("Uji pemulihan file");});
    waitScreen("Uji pemulihan");
  }
  void capture(String name)throws Exception{
    waitForIdleSync();Thread.sleep(480);
    android.graphics.Bitmap[] bit=new android.graphics.Bitmap[1];
    ui(()->{
      check(app.shell.getWidth()>0&&app.shell.getHeight()>0,"window measured");
      if(app.navBar!=null){
        check(app.navBar.isShown()&&app.navBar.getBottom()<=app.shell.getHeight(),"bottom nav bounds");
        for(int j=0;j<app.navBar.getChildCount();j++){
          View tab=app.navBar.getChildAt(j);
          check(tab.getWidth()>=app.dp(48)&&tab.getHeight()>=app.dp(48),"navigation touch area");
        }
      }
      bit[0]=android.graphics.Bitmap.createBitmap(app.shell.getWidth(),app.shell.getHeight(),android.graphics.Bitmap.Config.ARGB_8888);
      app.shell.draw(new android.graphics.Canvas(bit[0]));
    });
    try(java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream()){
      check(bit[0].compress(android.graphics.Bitmap.CompressFormat.PNG,100,out),"save screenshot");
      String data=android.util.Base64.encodeToString(out.toByteArray(),android.util.Base64.NO_WRAP);
      for(int i=0;i<data.length();i+=8192){
        Bundle packet=new Bundle();packet.putString("picture",name+" "+data.substring(i,Math.min(data.length(),i+8192)));
        sendStatus(2,packet);
      }
    }finally{bit[0].recycle();}
  }
  void layoutTest(boolean tablet)throws Exception{
    Store demo=new Store(getTargetContext(),null);
    demo.setup("Toko Contoh","pemilik","123456");demo.openShift(100000);
    String[] products={"Batik Parang","Kemeja Lurik","Selendang","Tas kanvas","Blus katun","Kain cap","Dompet batik"};
    for(int i=0;i<products.length;i++)demo.product(0,"B00"+(i+1),products[i],85000+i*10000,50000,i==5?0:100);
    int[] units={6,3,9,7,13,8,15};
    for(int i=0;i<7;i++){
      demo.quantity(1,units[i]);long id=demo.checkout(demo.token(),0,0,units[i]*85000,"Tunai","");
      java.util.Calendar cal=Profit.day();cal.add(java.util.Calendar.DATE,i-6);cal.add(java.util.Calendar.HOUR,10);
      demo.sql("UPDATE sales SET at=? WHERE id=?",cal.getTimeInMillis(),id);
    }
    demo.quantity(1,2);demo.quantity(2,1);
    ui(()->{app.store.close();app.store=demo;app.logged=true;Home.show(app);});
    check(app.wide()==tablet,"responsive breakpoint "+app.getResources().getConfiguration()+" width "+app.shell.getWidth());
    check(app.panes.getChildCount()==(tablet?2:1),"home columns");
    capture("home");
    ui(()->{check(((TextView)app.shell.findViewWithTag("today-sales")).getText().toString().equals(app.rp(1275000)),"dashboard sales");click("Kasir");});
    check(app.panes.getChildCount()==(tablet?2:1),"register columns");
    capture("pos");
    ui(()->{field("Cari atau pindai barcode","B003");click("Selendang");check(demo.subtotal()==370000,"search and add");click("Bayar");click("Uang pas");check(((EditText)app.shell.findViewWithTag("Uang diterima")).getText().toString().equals("370000"),"exact payment");app.onBackPressed();click("Toko");});
    capture("settings");
    ui(()->{app.store.role="Kasir";app.pos();check(find(app.shell,"Beranda")==null&&find(app.shell,"Laporan")==null,"restricted navigation");});
  }
  String grant(String id)throws Exception{
    java.security.Signature signer=java.security.Signature.getInstance("SHA256withECDSA");
    java.security.PrivateKey key=java.security.KeyFactory.getInstance("EC").generatePrivate(
      new java.security.spec.PKCS8EncodedKeySpec(android.util.Base64.decode(TestSigner.KEY,0)));
    String message="BZ1."+id+".123456ABCDEF";
    signer.initSign(key);signer.update(message.getBytes("US-ASCII"));
    return message+"."+android.util.Base64.encodeToString(signer.sign(),11);
  }
  void activateTest()throws Exception{
    waitScreen("Aktivasi Bizni");
    String sample="BZ1.ABCD1234ABCD1234ABCD23F8.44C2B79E6229.MEQCIEgc643UkdpJD7DPmGbW8_rznenjgXbv167m8qe1BdvNAiA85E9MIXP0OVGlzghAGNG5M8xJzdvNCePBLNVfMPYS4Q";
    String device=License.device(app),token=grant(device);
    check(License.valid(sample,sample.split("\\.")[1],ShippingKey.PUBLIC),"issuer compatibility");
    check(!License.valid(sample,device,ShippingKey.PUBLIC),"sample restricted");
    check(!License.valid(token,device,ShippingKey.PUBLIC),"test grants denied in production");
    reject(()->License.activate(app,token.replace("123456ABCDEF","123456ABCDE0")));
    String other=grant("000000000000000000000000");
    ui(()->{field("Kode aktivasi",other);click("Aktifkan lisensi");});
    check(!License.active(app)&&app.screen.equals("Aktivasi Bizni"),"wrong device");
    ui(()->{field("Kode aktivasi",token);click("Aktifkan lisensi");});
    check(License.active(app),"offline activation");
  }
  void legacyAccess()throws Exception{
    String saved=License.saved(app);
    check(License.active(app),"activation survives update");
    License.prefs(app).edit().clear().commit();
    ui(()->app.auth());waitScreen("Aktivasi Bizni");
    ui(()->{click("Backup dengan PIN pemilik");field("Nama pengguna","pemilik");field("PIN 6 angka","456789");click("Masuk untuk backup");});
    waitScreen("Buat backup");
    check(app.backupOnly&&app.navBar==null&&app.store.backup("qa-preserve").length>44,"backup before activation");
    ui(()->click("Kembali"));waitScreen("Aktivasi Bizni");
    ui(()->{field("Kode aktivasi",saved);click("Aktifkan lisensi");});
    waitScreen("Masuk ke toko");
    check(app.store.subtotal()==24000,"reactivation preserves cart");
  }
  void operationsDay()throws Exception{
    String file="day-qa.sqlite";
    getTargetContext().deleteDatabase(file);
    try(Store s=new Store(getTargetContext(),file);Store copy=new Store(getTargetContext(),null)){
      s.setup("Contoh","owner","123456");
      s.staff("tina","123456","Gudang");
      s.changeRole("tina","Kasir");s.resetPin("tina","789012");
      long vendor=s.party("Supplier","Pusat",""),buyer=s.party("Pelanggan","Lia","");
      s.membership(buyer,true);
      java.util.List<String[]> catalog=new java.util.ArrayList<>();
      for(int i=0;i<1000;i++)catalog.add(new String[]{"B"+i,"Produk "+i,"10000","6000","500"});
      Sheets.insert(s,catalog);
      java.util.List<Store.Line> order=java.util.Arrays.asList(new Store.Line("B0",100,6000),new Store.Line("B1",5,6000));
      s.saveInvoice(1,vendor,order,"INV-1","Besok");s.close();s.db();
      java.util.Map<String,Store.Line> draft=new java.util.LinkedHashMap<>();
      check(s.readInvoice(1,vendor,draft)[0].equals("INV-1")&&draft.size()==2,"draft survives reopen");
      copy.setup("Copy","owner","123456");copy.restore(s.backup("qa-day-backup"),"qa-day-backup");
      check(copy.number("SELECT count(*) FROM purchase_drafts")==1,"draft backup");
      s.finishInvoice(1,vendor,order,"INV-1","Besok");
      reject(()->s.finishInvoice(1,vendor,order,"INV-1","Besok"));
      check(s.number("SELECT count(*) FROM purchase_drafts")==0,"clear committed draft");
      s.payInvoice(1,630000);
      boolean denied=false;try{s.login("tina","123456");}catch(IllegalArgumentException e){denied=true;}
      check(denied,"old PIN blocked");s.login("tina","789012");
      check(s.cashier()&&!s.inventory(),"role applied");
      s.openShift(200000);
      s.quantity(2,2);s.park("Antrean");
      for(int i=0;i<200;i++){
        s.quantity(1,1);String token=s.token();
        long id=s.checkout(token,0,0,10000,i%2==0?"Tunai":"Transfer","");
        check(id==s.checkout(token,0,0,10000,"Tunai",""),"duplicate submission");
      }
      s.resumeCart(1);
      s.checkout(s.token(),0,0,25000,Store.MIX,"",buyer,8000);
      s.quantity(1,1);long credit=s.checkout(s.token(),0,0,10000,"Piutang","",buyer);
      s.collect(credit,5000);s.login("owner","123456");
      s.returnSale(1,1,"Ganti");s.cancel(2,"Batal");
      s.atomic(()->{s.sql("INSERT INTO expenses(at,note,amount) VALUES(?,?,?)",System.currentTimeMillis(),"Parkir",2000);s.recordCash("Parkir",-2000,0);});
      check(s.number("SELECT stock FROM products WHERE id=1")==401&&s.number("SELECT stock FROM products WHERE id=2")==503,"closing inventory");
      check(s.number("SELECT sum(due) FROM balances")==5000&&s.number("SELECT sum(due) FROM debts")==0,"closing debt");
      check(s.expected(1)==1205000,"closing cash");
      s.closeShift(1,1205000);
      Profit p=new Profit(s,0,Long.MAX_VALUE);
      check(p.revenue==2010000&&p.cost==1206000&&p.net==802000,"day profit");
      for(int width:new int[]{32,48}){
        String payload=Kasir.thermalText("Batik × 2 · Rp1234567890000123456789012345678901234567890\nTOTAL Rp20.000",width);
        for(String line:payload.split("\n"))check(line.length()<=width,"thermal width");
        check(payload.contains("TOTAL Rp20.000"),"print total");
      }
      byte[] saved=s.backup("qa-day-backup");
      try(Store test=new Store(getTargetContext(),null)){
        test.setup("Pulih","owner","123456");
        org.json.JSONObject bad=Store.open(saved,"qa-day-backup");bad.getJSONArray("sales").getJSONArray(0).put(5,9000);
        boolean refused=false;try{test.importDoc(bad,false);}catch(Exception e){refused=true;}
        check(refused&&test.empty(),"inconsistent receipt rollback");
        test.restore(saved,"qa-day-backup");
        check(test.number("SELECT count(*) FROM sales")==202&&test.number("SELECT actual-expected FROM shifts")==0&&new Profit(test,0,Long.MAX_VALUE).net==802000,"day restore");
        test.integrity();
      }
    }finally{getTargetContext().deleteDatabase(file);}
  }
  public void onStart(){
    Bundle result=new Bundle();
    try{
      Intent i=new Intent(getTargetContext(),Kasir.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      app=(Kasir)startActivitySync(i);waitForIdleSync();
      Store db=app.store;
      if("day".equals(phase)){operationsDay();}
      else if("production".equals(phase)){
        waitScreen("Aktivasi Bizni");
        String invalid=grant(License.device(app));
        ui(()->{field("Kode aktivasi",invalid);click("Aktifkan lisensi");});
        check(!License.active(app)&&"Aktivasi Bizni".equals(app.screen),"production rejects QA license");
      }
      else if("phone".equals(phase)||"tablet".equals(phase)){layoutTest("tablet".equals(phase));}
      else if("setup".equals(phase)){
        activateTest();waitScreen("Buat toko");check(db.db().getVersion()==8,"legacy database");
        ui(()->{field("Nama toko","Toko Uji");field("Nama pengguna","pemilik");field("PIN 6 angka","456789");field("Ulangi PIN","456789");click("Buat toko & masuk");});
        waitScreen("Beranda");ui(()->click("Kasir"));waitScreen("Kasir");
        ui(()->{click("Tambah barang");field("Nama barang","Kain");field("SKU atau barcode","00123");field("Harga jual","12000");field("Harga modal","7000");field("Stok awal","100");click("Simpan barang");click("Kasir");click("Kain");click("+");});
        ui(()->{
          check(app.shell.findViewWithTag("sync-status")!=null,"cashier status");
          app.syncStatus.show();check(app.syncStatus.dialog.isShowing(),"details");app.syncStatus.dialog.dismiss();
        });
        ui(()->{click("Toko");click("Riwayat sinkronisasi");click("Kembali");click("Kasir");});
        check(db.subtotal()==24000,"saved cart");
        check(db.number("SELECT stock FROM products")==100,"pre-sale stock");
      }else if("pay".equals(phase)){
        check(db.db().getVersion()==9,"schema migrated");legacyAccess();login();check(db.subtotal()==24000,"cart after restart");
        ui(()->{click("Buka shift");field("Modal awal (Rp)","100000");click("Buka shift");});
        String token=db.token();
        ui(()->{click("Bayar");field("Uang diterima","1000");click("Simpan transaksi");});
        check(db.number("SELECT count(*) FROM sales")==0,"underpayment");
        ui(()->{field("Uang diterima","30000");click("Simpan transaksi");});
        waitScreen("Nota BZ-000001");
        check(db.number("SELECT paid-total FROM sales")==6000,"change");
        check(db.checkout(token,0,0,30000,"Tunai","")==1,"retry identity");
        check(db.number("SELECT count(*) FROM sales")==1&&db.number("SELECT stock FROM products")==98,"one sale");
        ui(()->{click("Transaksi baru");click("Laporan");});
        waitScreen("Laporan");
        ui(()->{click("Laba rugi");click("Bulan lalu");click("Hari ini");click("Kembali ke laporan");});
        waitScreen("Laporan");
      }else if("crash".equals(phase)){
        login();
        db.db().beginTransaction();
        db.sql("UPDATE products SET stock=0");
        db.sql("DELETE FROM moves");
        android.util.Log.i("BizniQA","UNCOMMITTED");
        android.os.Process.killProcess(android.os.Process.myPid());
      }else if("backup".equals(phase)){
        login();db.integrity();
        check(db.number("SELECT stock FROM products")==98&&db.number("SELECT count(*) FROM moves")==2,"crash rollback");
        check(db.expected(db.shift())==124000,"shift survived crash");shiftTest();retail9();backupCheck(db);
      }else if("lan".equals(phase)){syncTest();}
      else if("background".equals(phase)){
        android.content.Context context=getTargetContext();
        check(!AutoSync.running,"unpaired service");
        check(AutoSync.prefs(context).edit().putBoolean("enabled",true).putString("group",db.group())
          .putString("peer."+Lan.nonce(),Lan.code()+Lan.code()).commit(),"store pairing");
        ui(()->AutoSync.start(app));
        for(int n=0;n<100&&!AutoSync.running;n++)Thread.sleep(100);
        check(AutoSync.running,"start service");
        ui(()->app.finishAndRemoveTask());
        waitForIdleSync();Thread.sleep(2500);
        check(app.isFinishing()&&AutoSync.running,"service survives closing task");
      }else{
        login();check(db.number("SELECT stock FROM products")==98&&db.number("SELECT total FROM sales")==24000,"durable sale");
        check(db.subtotal()==0,"cart cleared");
        byte[] backup=legacy();
        db.close();getTargetContext().deleteDatabase("kasir.sqlite");
        Store fresh=new Store(getTargetContext());fresh.setup("Baru","pemilik","456789");
        boolean rejected=false;try{fresh.restore(backup,"incorrect");}catch(Exception expected){rejected=true;}
        check(rejected&&fresh.number("SELECT count(*) FROM products")==0,"bad backup password");
        fresh.restore(backup,"offline-qa-123");
        check(fresh.number("SELECT stock FROM products")==98,"restored");
        fresh.cancel(1,"Uji");
        check(fresh.number("SELECT stock FROM products")==100,"void stock");
        fresh.openShift(0);fresh.quantity(1,101);boolean blocked=false;
        try{fresh.checkout(fresh.token(),0,0,2000000,"Tunai","");}catch(IllegalArgumentException expected){blocked=true;}
        check(blocked&&fresh.number("SELECT stock FROM products")==100,"insufficient stock");
        fresh.sql("UPDATE owner SET negative=1");
        fresh.checkout(fresh.token(),12000,10,1400000,"Tunai","Uji");
        check(fresh.number("SELECT stock FROM products")==-1&&fresh.number("SELECT total FROM sales WHERE id=2")==1320000,"negative stock and pricing");
        fresh.closeShift(fresh.shift(),1320000);operations(fresh);
      }
      result.putString("stream","PASS Bizni offline "+phase+"\n");finish(-1,result);
    }catch(Throwable e){result.putString("stream","FAILED "+android.util.Log.getStackTraceString(e));finish(0,result);}
  }
}
