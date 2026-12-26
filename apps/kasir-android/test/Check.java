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
        byte[] backup=db.backup("offline-qa-123");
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
        fresh.close();
      }
      result.putString("stream","PASS Bizni offline "+phase+"\n");finish(-1,result);
    }catch(Throwable e){result.putString("stream","FAILED "+android.util.Log.getStackTraceString(e));finish(0,result);}
  }
}
