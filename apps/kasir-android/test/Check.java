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
    waitScreen("Masuk ke toko");ui(()->{field("Nama pengguna","pemilik");field("PIN 6 angka","456789");click("Masuk");});waitScreen("Kasir");
  }
  static void reject(Runnable r){
    try{r.run();}catch(IllegalArgumentException ok){return;}
    throw new AssertionError("Invalid operation accepted");
  }
  void operations(Store s)throws Exception{
    long sup=s.party("Supplier","Grosir","012");
    s.buy(sup,"00123",100,6000,"A");
    check(s.number("SELECT stock FROM products")==99,"purchase 100");
    s.giveBack(1,2);
    reject(()->s.giveBack(1,99));
    check(s.number("SELECT stock FROM products")==97,"return");
    s.staff("tina","123456","Kasir");
    s.login("tina","123456");
    reject(()->s.adjust(1,10,"denied"));
    reject(()->s.buy(sup,"00123",1,1000,""));
    long buyer=s.party("Pelanggan","Rani","123");
    s.quantity(1,1);
    reject(()->s.checkout(s.token(),0,0,12000,"Piutang",""));
    long sale=s.checkout(s.token(),0,0,12000,"Piutang","",buyer);
    s.collect(sale,5000);
    reject(()->s.collect(sale,7001));
    check(s.number("SELECT due FROM balances")==7000,"partial");
    s.login("pemilik","456789");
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
    clone.close();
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
  public void onStart(){
    Bundle result=new Bundle();
    try{
      Intent i=new Intent(getTargetContext(),Kasir.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      app=(Kasir)startActivitySync(i);waitForIdleSync();
      Store db=app.store;
      if("setup".equals(phase)){
        waitScreen("Buat toko");
        ui(()->{field("Nama toko","Toko Uji");field("Nama pengguna","pemilik");field("PIN 6 angka","456789");field("Ulangi PIN","456789");click("Buat toko & masuk");});
        waitScreen("Kasir");
        ui(()->{click("Tambah barang");field("Nama barang","Kain");field("SKU atau barcode","00123");field("Harga jual","12000");field("Harga modal","7000");field("Stok awal","100");click("Simpan barang");click("Kasir");click("Kain");click("+");});
        check(db.subtotal()==24000,"saved cart");
        check(db.number("SELECT stock FROM products")==100,"pre-sale stock");
      }else if("pay".equals(phase)){
        login();check(db.subtotal()==24000,"cart after restart");String token=db.token();
        ui(()->{click("Bayar");field("Uang diterima","1000");click("Simpan transaksi");});
        check(db.number("SELECT count(*) FROM sales")==0,"underpayment");
        ui(()->{field("Uang diterima","30000");click("Simpan transaksi");});
        waitScreen("Nota BZ-000001");
        check(db.number("SELECT paid-total FROM sales")==6000,"change");
        check(db.checkout(token,0,0,30000,"Tunai","")==1,"retry identity");
        check(db.number("SELECT count(*) FROM sales")==1&&db.number("SELECT stock FROM products")==98,"one sale");
        ui(()->{click("Transaksi baru");click("Laporan");});
        waitScreen("Laporan");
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
        fresh.quantity(1,101);boolean blocked=false;
        try{fresh.checkout(fresh.token(),0,0,2000000,"Tunai","");}catch(IllegalArgumentException expected){blocked=true;}
        check(blocked&&fresh.number("SELECT stock FROM products")==100,"insufficient stock");
        fresh.sql("UPDATE owner SET negative=1");
        fresh.checkout(fresh.token(),12000,10,1400000,"Tunai","Uji");
        check(fresh.number("SELECT stock FROM products")==-1&&fresh.number("SELECT total FROM sales WHERE id=2")==1320000,"negative stock and pricing");
        operations(fresh);
      }
      result.putString("stream","PASS Bizni offline "+phase+"\n");finish(-1,result);
    }catch(Throwable e){result.putString("stream","FAILED "+android.util.Log.getStackTraceString(e));finish(0,result);}
  }
}
