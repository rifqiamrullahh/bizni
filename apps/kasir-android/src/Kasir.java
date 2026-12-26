package id.bizni.kasir;

import android.app.*;
import android.content.*;
import android.database.Cursor;
import android.graphics.*;
import android.graphics.drawable.*;
import android.os.*;
import android.text.*;
import android.view.*;
import android.view.inputmethod.*;
import android.widget.*;
import android.net.Uri;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import java.text.SimpleDateFormat;
import static id.bizni.kasir.Store.require;

public class Kasir extends Activity {
  static final int RED=0xffb51e30, INK=0xff162237, MUTED=0xff516078, BG=0xfff3f5f9, WHITE=Color.WHITE, GREEN=0xff086c55;
  final Locale locale=new Locale("id","ID");
  final ExecutorService worker=Executors.newSingleThreadExecutor();
  Store store;
  LinearLayout shell,body,foot;
  ScrollView scroll;
  TextView alert;
  String screen="",returnPage="Kasir";
  boolean logged,busy;
  long lastPause;
  String password="";
  byte[] pendingFile;
  int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
  String rp(long n){return String.format(locale,"Rp%,d",n);}
  String time(long t){return new SimpleDateFormat("dd MMM yyyy · HH:mm",locale).format(new Date(t));}
  String invoice(long id){return String.format(Locale.ROOT,"BZ-%06d",id);}
  String val(EditText e){return e.getText().toString().trim();}
  long num(EditText e,long max){
    String s=val(e);if(s.isEmpty())return 0;
    require(s.matches("[0-9]{1,15}")&&Long.parseLong(s)<=max,"Periksa angka pada "+e.getHint());
    return Long.parseLong(s);
  }
  GradientDrawable shape(int color,int radius){
    GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));return d;
  }
  <T extends View>T add(LinearLayout parent,T child,int gap){
    boolean row=parent.getOrientation()==LinearLayout.HORIZONTAL;
    LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(row?0:-1,-2,row?1:0);
    if(row&&parent.getChildCount()>0)lp.leftMargin=dp(6);
    lp.bottomMargin=dp(gap);parent.addView(child,lp);return child;
  }
  LinearLayout box(LinearLayout parent,boolean row){
    LinearLayout b=new LinearLayout(this);b.setOrientation(row?0:1);b.setGravity(Gravity.CENTER_VERTICAL);return add(parent,b,0);
  }
  LinearLayout card(){
    LinearLayout b=box(body,false);b.setBackground(shape(WHITE,16));b.setPadding(dp(14),dp(14),dp(14),dp(8));
    ((LinearLayout.LayoutParams)b.getLayoutParams()).bottomMargin=dp(12);return b;
  }
  TextView txt(LinearLayout p,String s,int size,int color){
    TextView t=add(p,new TextView(this),6);t.setText(s);t.setTextSize(size);t.setTextColor(color);
    if(size>=17)t.setTypeface(Typeface.DEFAULT_BOLD);return t;
  }
  TextView hint(LinearLayout p,String s){return txt(p,s,14,MUTED);}
  void error(String s){alert.setText(s);alert.setVisibility(View.VISIBLE);}
  void safe(Runnable task){
    if(busy)return;alert.setVisibility(View.GONE);
    try{task.run();}catch(IllegalArgumentException ex){error(ex.getMessage());}
    catch(ArithmeticException ex){error("Jumlah terlalu besar. Kurangi isi keranjang.");}
    catch(Exception ex){error("Operasi gagal. Periksa penyimpanan dan data toko.");}
  }
  Button button(LinearLayout p,String s,boolean primary,Runnable action){
    Button b=add(p,new Button(this),7);b.setText(s);b.setTextSize(15);b.setAllCaps(false);b.setMinWidth(0);b.setMinimumWidth(0);
    b.setTextColor(primary?WHITE:INK);b.setPadding(dp(6),dp(10),dp(6),dp(10));b.setMinHeight(dp(48));b.setElevation(0);b.setStateListAnimator(null);
    b.setBackground(new RippleDrawable(android.content.res.ColorStateList.valueOf(0x22000000),shape(primary?RED:0xffe9eef5,12),null));
    b.setOnClickListener(v->safe(action));return b;
  }
  EditText field(LinearLayout p,String label,String value,int kind){
    TextView title=txt(p,label,14,INK);EditText e=add(p,new EditText(this),12);e.setId(View.generateViewId());e.setTag(label);title.setLabelFor(e.getId());
    e.setSingleLine();e.setTextSize(16);e.setHint(label);e.setTextColor(INK);e.setHintTextColor(MUTED);
    e.setInputType(kind==1?InputType.TYPE_CLASS_NUMBER:kind==2?InputType.TYPE_CLASS_NUMBER|InputType.TYPE_NUMBER_VARIATION_PASSWORD:kind==3?InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD:InputType.TYPE_CLASS_TEXT);
    e.setFilters(new InputFilter[]{new InputFilter.LengthFilter(kind==2?6:kind==1?15:100)});
    e.setMinHeight(dp(48));e.setPadding(dp(12),dp(8),dp(12),dp(8));e.setText(value);return e;
  }
  void focus(EditText e){e.requestFocus();e.selectAll();e.post(()->{if(e.isAttachedToWindow())getSystemService(InputMethodManager.class).showSoftInput(e,0);});}
  void enter(EditText e,Runnable task){
    e.setImeOptions(EditorInfo.IME_ACTION_DONE);
    e.setOnEditorActionListener((v,a,k)->{if(k==null||k.getAction()==KeyEvent.ACTION_DOWN)safe(task);return true;});
  }
  void watch(EditText e,Runnable fn){
    e.addTextChangedListener(new TextWatcher(){
      public void beforeTextChanged(CharSequence s,int a,int b,int c){}
      public void onTextChanged(CharSequence s,int a,int b,int c){}
      public void afterTextChanged(Editable e){fn.run();}
    });
  }
  void page(String name,boolean nav){
    if(getCurrentFocus()!=null)getSystemService(InputMethodManager.class).hideSoftInputFromWindow(getCurrentFocus().getWindowToken(),0);
    screen=name;shell.removeAllViews();
    LinearLayout header=box(shell,true);header.setPadding(dp(16),dp(12),dp(16),dp(6));header.setBackgroundColor(WHITE);
    txt(header,"Bizni",22,RED);
    TextView shop=hint(header,logged?store.text("SELECT store FROM owner"):"Kasir mandiri");shop.setGravity(Gravity.END);shop.setMaxLines(2);
    if(nav){
      LinearLayout tabs=box(shell,true);tabs.setPadding(dp(8),dp(6),dp(8),0);
      for(String tab:new String[]{"Kasir","Barang","Laporan","Toko"})button(tabs,tab,name.equals(tab),()->route(tab));
    }
    alert=txt(shell,"",15,RED);alert.setPadding(dp(16),dp(4),dp(16),dp(4));alert.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);alert.setVisibility(View.GONE);
    scroll=new ScrollView(this);shell.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
    body=new LinearLayout(this);body.setOrientation(1);body.setPadding(dp(14),dp(12),dp(14),dp(16));scroll.addView(body);
    foot=box(shell,false);foot.setPadding(dp(14),dp(6),dp(14),dp(4));foot.setBackgroundColor(WHITE);
    if(!nav)txt(body,name,24,INK);
  }
  void route(String tab){
    if(!logged){auth();return;}
    if(tab.equals("Kasir"))pos();else if(tab.equals("Barang"))catalog(false);else if(tab.equals("Laporan"))report(0);else settings();
  }
  public void onCreate(Bundle state){
    super.onCreate(state);store=new Store(this);shell=new LinearLayout(this);shell.setOrientation(1);shell.setBackgroundColor(BG);
    shell.setOnApplyWindowInsetsListener((v,i)->{v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;});
    setContentView(shell);auth();
  }
  public void onStop(){lastPause=SystemClock.elapsedRealtime();super.onStop();}
  public void onResume(){super.onResume();if(logged&&!busy&&lastPause>0&&SystemClock.elapsedRealtime()-lastPause>300000)auth();}
  public void onDestroy(){worker.shutdown();if(!busy)store.close();super.onDestroy();}
  public void onBackPressed(){
    if(busy)return;
    if(!logged||screen.equals("Kasir")){if(logged)auth();else finish();return;}
    if(screen.equals("Ubah barang")||screen.equals("Tambah barang"))catalog(false);
    else if(screen.startsWith("Nota "))route(returnPage);else pos();
  }
  public boolean onKeyDown(int code,KeyEvent event){
    if(code==KeyEvent.KEYCODE_F8&&screen.equals("Kasir")&&logged){safe(this::pay);return true;}
    return super.onKeyDown(code,event);
  }
  void background(Callable<Void> task,Runnable success){
    busy=true;alert.setTextColor(MUTED);error("Mohon tunggu…");
    worker.execute(()->{
      String failure=null;
      try{task.call();}catch(IllegalArgumentException e){failure=e.getMessage();}catch(Exception e){failure="Proses gagal. Periksa file, kata sandi, dan ruang penyimpanan.";}
      final String message=failure;
      runOnUiThread(()->{busy=false;if(isDestroyed()){store.close();return;}alert.setTextColor(RED);if(message!=null)error(message);else safe(success);});
    });
  }
  void auth(){
    logged=false;password="";pendingFile=null;boolean init=store.number("SELECT count(*) FROM owner")==0;
    page(init?"Buat toko":"Masuk ke toko",false);
    LinearLayout c=card();hint(c,init?"Data tersimpan di perangkat ini. Tidak perlu akun online.":store.text("SELECT store FROM owner"));
    EditText name=init?field(c,"Nama toko","",0):null,user=field(c,"Nama pengguna","",0),pin=field(c,"PIN 6 angka","",2),confirm=init?field(c,"Ulangi PIN","",2):null;
    Runnable submit=()->{
      String owner=val(user),secret=val(pin),shop=init?val(name):"";
      if(init)require(secret.equals(val(confirm)),"Konfirmasi PIN berbeda.");
      background(()->{if(init)store.setup(shop,owner,secret);else store.login(owner,secret);return null;},()->{logged=true;pos();});
    };
    button(c,init?"Buat toko & masuk":"Masuk",true,submit);enter(init?confirm:pin,submit);
    hint(body,"Bizni Kasir 0.2.0 · Offline");
  }
  void product(long id){
    page(id==0?"Tambah barang":"Ubah barang",false);LinearLayout c=card();
    String code="",title="",price="",cost="",stock="0";
    if(id>0)try(Cursor x=store.query("SELECT sku,name,price,cost,stock FROM products WHERE id=?",""+id)){
      x.moveToFirst();code=x.getString(0);title=x.getString(1);price=x.getString(2);cost=x.getString(3);stock=x.getString(4);
    }
    EditText name=field(c,"Nama barang",title,0),sku=field(c,"SKU atau barcode",code,0),sale=field(c,"Harga jual",price,1),base=field(c,"Harga modal",cost,1);
    EditText initial=id==0?field(c,"Stok awal","",1):null;
    if(id!=0){
      txt(c,"Stok saat ini · "+stock,17,INK);
      button(c,"Barang masuk atau koreksi",false,()->adjust(id));
      button(c,"Riwayat stok",false,()->moves(id));
    }
    button(foot,"Simpan barang",true,()->{
      store.product(id,val(sku),val(name),num(sale,1000000000),num(base,1000000000),id==0?num(initial,1000000):0);
      catalog(false);
    });
    button(foot,"Batal",false,()->catalog(false));
  }
  void adjust(long id){
    page("Perubahan stok",false);LinearLayout c=card();
    txt(c,store.text("SELECT name FROM products WHERE id=?",""+id),18,INK);
    EditText q=field(c,"Jumlah unit","",1),note=field(c,"Alasan atau nama supplier","",0);
    button(c,"Tambah stok",true,()->{store.adjust(id,num(q,1000000),val(note));product(id);});
    button(c,"Kurangi stok",false,()->{store.adjust(id,-num(q,1000000),val(note));product(id);});
    button(foot,"Kembali",false,()->product(id));
  }
  void moves(long id){
    page("Riwayat stok",false);hint(body,"100 perubahan terakhir");
    try(Cursor x=store.query("SELECT at,qty,reason FROM moves WHERE product=? ORDER BY id DESC LIMIT 100",""+id)){
      while(x.moveToNext()){LinearLayout c=card();txt(c,(x.getLong(1)>0?"+":"")+x.getLong(1)+" · "+x.getString(2),17,INK);hint(c,time(x.getLong(0)));}
    }
    button(foot,"Kembali",false,()->product(id));
  }
  void addItem(long id){
    long q=store.number("SELECT coalesce(max(qty),0) FROM cart WHERE product=?",""+id);
    store.quantity(id,q+1);pos();
    EditText barcode=shell.findViewWithTag("Cari atau pindai barcode");barcode.requestFocus();
  }
  void results(LinearLayout list,String term,boolean selling,int offset){
    list.removeAllViews();
    String like="%"+term+"%";
    try(Cursor x=store.query("SELECT id,name,sku,price,stock FROM products WHERE name LIKE ? OR sku LIKE ? ORDER BY (sku=?) DESC,name COLLATE NOCASE,id LIMIT 31 OFFSET ?",like,like,term,""+offset)){
      int n=0;
      while(x.moveToNext()&&n++<30){
        long id=x.getLong(0),stock=x.getLong(4);
        Button b=button(list,x.getString(1)+" · "+rp(x.getLong(3))+"\n"+x.getString(2)+"   /   Stok "+stock,false,()->{if(selling)addItem(id);else product(id);});
        b.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);b.setPadding(dp(14),dp(10),dp(14),dp(10));
        if(stock<0)b.setTextColor(RED);
      }
      if(n==0)hint(list,"Barang tidak ditemukan.");
      if(offset>0)button(list,"Sebelumnya",false,()->{results(list,term,selling,offset-30);scroll.scrollTo(0,0);});
      if(n>30)button(list,"Berikutnya",false,()->{results(list,term,selling,offset+30);scroll.scrollTo(0,0);});
    }
  }
  void catalog(boolean selling){
    if(!selling){page("Barang",true);button(foot,"Tambah barang",true,()->product(0));}
    LinearLayout c=card();EditText term=field(c,selling?"Cari atau pindai barcode":"Cari nama atau SKU","",0);
    LinearLayout list=box(c,false);
    Runnable refresh=()->results(list,val(term),selling,0);
    watch(term,()->safe(refresh));
    enter(term,()->{
      if(!selling){refresh.run();return;}
      long id=store.number("SELECT coalesce(max(id),0) FROM products WHERE sku=?",val(term));
      if(id>0)addItem(id);else{refresh.run();error("Barcode tidak ditemukan. Pilih barang dari hasil pencarian.");}
    });
    refresh.run();
  }
  void pos(){
    page("Kasir",true);
    if(store.number("SELECT count(*) FROM products")==0){
      LinearLayout c=card();txt(c,"Mulai berjualan",20,INK);hint(c,"Masukkan nama, harga dan stok barang pertama.");
      button(c,"Tambah barang",true,()->product(0));button(c,"Pulihkan backup",false,()->backup(false));return;
    }
    LinearLayout c=card();long count=store.number("SELECT coalesce(sum(qty),0) FROM cart");
    txt(c,"Keranjang · "+count+" unit",18,INK);
    if(count==0)hint(c,"Pilih barang atau pindai barcode untuk memulai.");
    try(Cursor x=store.query("SELECT product,name,price,qty,stock FROM cart JOIN products ON product=products.id ORDER BY product")){
      while(x.moveToNext()){
        long id=x.getLong(0),price=x.getLong(2),qty=x.getLong(3),stock=x.getLong(4);
        txt(c,x.getString(1)+"  ·  "+rp(price*qty),17,INK);
        txt(c,rp(price)+"/unit   ·   Sisa stok "+(stock-qty),14,stock<qty?RED:MUTED);
        LinearLayout r=box(c,true);
        button(r,"−",false,()->{store.quantity(id,qty-1);pos();});
        button(r,""+qty,false,()->{
          EditText entry=new EditText(this);entry.setInputType(InputType.TYPE_CLASS_NUMBER);entry.setText(""+qty);entry.selectAll();
          new AlertDialog.Builder(this).setTitle("Jumlah unit").setView(entry).setNegativeButton("Batal",null)
            .setPositiveButton("Simpan",(d,i)->safe(()->{require(!val(entry).isEmpty(),"Isi jumlah.");store.quantity(id,num(entry,1000000));pos();})).show();
        });
        button(r,"+",false,()->{store.quantity(id,qty+1);pos();});
      }
    }
    if(count>0)button(c,"Kosongkan",false,()->new AlertDialog.Builder(this).setMessage("Kosongkan keranjang?").setNegativeButton("Batal",null).setPositiveButton("Ya",(d,i)->safe(()->{store.clear();pos();})).show());
    catalog(true);
    Button next=button(foot,"Bayar  ·  "+rp(store.subtotal()),true,this::pay);next.setEnabled(count>0);next.setAlpha(count>0?1f:.55f);
  }
  void pay(){
    long sub=store.subtotal();require(sub>0,"Keranjang kosong.");
    String token=store.token();page("Pembayaran",false);LinearLayout c=card();
    TextView total=txt(c,rp(sub),28,INK);
    EditText amount=field(c,"Uang diterima","",1);
    TextView change=txt(c,"",17,GREEN);
    LinearLayout methods=box(c,true);Button[] options=new Button[3];int[] choice={0};
    EditText disc=field(c,"Diskon rupiah","",1),tax=field(c,"Pajak persen","",1),note=field(c,"Pelanggan atau catatan","",0);
    TextView explain=hint(c,"");
    Runnable calc=()->{
      try{
        long sum=Store.total(sub,num(disc,sub),num(tax,100));
        total.setText(rp(sum));
        long diff=choice[0]==0?num(amount,999999999999999L)-sum:0;
        change.setTextColor(diff<0?RED:GREEN);change.setText(choice[0]!=0?"Pastikan pembayaran sudah diterima":diff<0?"Kurang "+rp(-diff):"Kembali "+rp(diff));
        explain.setText(choice[0]==0?"":"Pencatatan manual. Konfirmasi di perangkat pembayaran terlebih dahulu.");
      }catch(RuntimeException e){total.setText("Periksa nominal");change.setText("");}
    };
    for(int i=0;i<3;i++){
      final int k=i;
      options[i]=button(methods,Store.METHODS[i],i==0,()->{
        choice[0]=k;
        for(int j=0;j<3;j++){options[j].setBackground(shape(k==j?RED:0xffe9eef5,12));options[j].setTextColor(k==j?WHITE:INK);}
        amount.setEnabled(k==0);amount.setText("");calc.run();
      });
    }
    watch(amount,calc);watch(disc,calc);watch(tax,calc);calc.run();
    Runnable submit=()->{
      if(!screen.equals("Pembayaran"))return;
      long d=num(disc,sub),pct=num(tax,100),sum=Store.total(sub,d,pct);
      long tender=choice[0]==0?num(amount,999999999999999L):sum;
      Runnable commit=()->{
        long sale=store.checkout(token,d,pct,tender,Store.METHODS[choice[0]],val(note));
        returnPage="Kasir";receipt(sale);
      };
      if(choice[0]==0)commit.run();
      else new AlertDialog.Builder(this).setMessage("Sudah menerima "+rp(sum)+" melalui "+Store.METHODS[choice[0]]+"?").setNegativeButton("Batal",null).setPositiveButton("Sudah",(v,k)->safe(commit)).show();
    };
    button(foot,"Simpan transaksi",true,submit);button(foot,"Kembali ke kasir",false,this::pos);enter(amount,submit);focus(amount);
  }
  void receipt(long sale){
    String id=""+sale;page("Nota "+invoice(sale),false);
    LinearLayout c=card();StringBuilder b=new StringBuilder(store.text("SELECT store FROM owner")).append("\n").append(invoice(sale)).append("\n");
    boolean canceled;
    try(Cursor x=store.query("SELECT at,subtotal,discount,tax,total,paid,method,note,void_at,reason FROM sales WHERE id=?",id)){
      x.moveToFirst();canceled=!x.isNull(8);
      if(canceled)b.append("DIBATALKAN · ").append(x.getString(9)).append("\n");
      b.append(time(x.getLong(0))).append("\n-----------------------------\n");
      try(Cursor row=store.query("SELECT name,qty,price FROM items WHERE sale=? ORDER BY id",id)){
        while(row.moveToNext())b.append(row.getString(0)).append("\n").append(row.getLong(1)).append(" × ").append(rp(row.getLong(2))).append(" = ").append(rp(row.getLong(1)*row.getLong(2))).append("\n");
      }
      b.append("-----------------------------\nSubtotal  ").append(rp(x.getLong(1))).append("\nDiskon    ").append(rp(x.getLong(2))).append("\nPajak     ").append(rp(x.getLong(3))).append("\nTOTAL     ").append(rp(x.getLong(4))).append("\n").append(x.getString(6)).append("  ").append(rp(x.getLong(5))).append("\nKembali   ").append(rp(x.getLong(5)-x.getLong(4))).append("\n").append(x.getString(7)).append("\nTerima kasih");
      txt(c,canceled?"Dibatalkan":"Kembali "+rp(x.getLong(5)-x.getLong(4)),22,canceled?RED:GREEN);
    }
    String content=b.toString();TextView receipt=txt(c,content,15,INK);receipt.setTypeface(Typeface.MONOSPACE);receipt.setTextIsSelectable(true);
    LinearLayout row=box(c,true);button(row,"Cetak / PDF",false,()->Printer.print(this,invoice(sale),content));
    button(row,"Bagikan",false,()->startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,content),"Bagikan nota")));
    if(!canceled&&returnPage.equals("Laporan"))button(c,"Batalkan transaksi",false,()->{
      EditText why=new EditText(this);why.setHint("Alasan pembatalan");
      new AlertDialog.Builder(this).setTitle("Batalkan nota dan kembalikan stok?").setMessage("Pengembalian uang dilakukan manual.").setView(why)
        .setNegativeButton("Kembali",null).setPositiveButton("Batalkan nota",(d,k)->safe(()->{store.cancel(sale,val(why));receipt(sale);})).show();
    });
    button(foot,returnPage.equals("Kasir")?"Transaksi baru":"Kembali ke laporan",true,()->route(returnPage));
  }
  void report(int offset){
    page("Laporan",true);
    Calendar day=Calendar.getInstance();day.add(Calendar.DATE,offset);day.set(Calendar.HOUR_OF_DAY,0);day.set(Calendar.MINUTE,0);day.set(Calendar.SECOND,0);day.set(Calendar.MILLISECOND,0);
    String from=""+day.getTimeInMillis();String title=new SimpleDateFormat("dd MMM yyyy",locale).format(day.getTime());
    day.add(Calendar.DATE,1);String to=""+day.getTimeInMillis();
    LinearLayout dates=box(body,true);button(dates,"‹ Hari lalu",false,()->report(offset-1));
    button(dates,"Hari ini",false,()->report(0));button(dates,"Berikut ›",false,()->report(offset+1)).setEnabled(offset<0);
    LinearLayout c=card();txt(c,title,18,INK);
    String where=" FROM sales WHERE void_at IS NULL AND at>=? AND at<?";
    long sales=store.number("SELECT coalesce(sum(total),0)"+where,from,to),tax=store.number("SELECT coalesce(sum(tax),0)"+where,from,to);
    long expense=store.number("SELECT coalesce(sum(amount),0) FROM expenses WHERE at>=? AND at<?",from,to);
    String sold=" FROM items JOIN sales ON items.sale=sales.id WHERE void_at IS NULL AND at>=? AND at<?";
    long cost=store.number("SELECT coalesce(sum(qty*cost),0)"+sold,from,to);
    txt(c,rp(sales),26,INK);hint(c,store.number("SELECT count(*)"+where,from,to)+" transaksi · termasuk pajak "+rp(tax));
    for(String method:Store.METHODS)hint(c,method+" · "+rp(store.number("SELECT coalesce(sum(total),0)"+where+" AND method=?",from,to,method)));
    hint(c,"Modal terjual · "+rp(cost)+"\nPengeluaran · "+rp(expense));
    if(store.number("SELECT count(*)"+sold+" AND cost=0",from,to)>0)hint(c,"Laba belum tersedia karena harga modal belum lengkap.");
    else txt(c,"Estimasi laba "+rp(sales-tax-cost-expense),17,GREEN);
    hint(c,"Waktu mengikuti HP. Nota batal dikeluarkan dari hari penjualan.");
    button(c,"Catat pengeluaran hari ini",false,this::expense);
    try(Cursor x=store.query("SELECT note,amount FROM expenses WHERE at>=? AND at<? ORDER BY id DESC",from,to)){
      while(x.moveToNext())hint(c,x.getString(0)+" · "+rp(x.getLong(1)));
    }
    txt(body,"Riwayat nota",19,INK);
    try(Cursor x=store.query("SELECT id,at,total,method,void_at FROM sales WHERE at>=? AND at<? ORDER BY id DESC",from,to)){
      if(x.getCount()==0)hint(body,"Belum ada transaksi.");
      while(x.moveToNext()){
        long id=x.getLong(0);
        button(body,invoice(id)+" · "+rp(x.getLong(2))+" · "+(x.isNull(4)?x.getString(3):"Batal")+"\n"+time(x.getLong(1)),false,()->{returnPage="Laporan";receipt(id);});
      }
    }
  }
  void expense(){
    page("Pengeluaran",false);LinearLayout c=card();
    EditText reason=field(c,"Keperluan","",0),amount=field(c,"Nominal","",1);
    button(c,"Simpan pengeluaran",true,()->{
      long n=num(amount,999999999999L);require(n>0&&!val(reason).isEmpty(),"Isi keperluan dan nominal.");
      store.sql("INSERT INTO expenses(at,note,amount) VALUES(?,?,?)",System.currentTimeMillis(),val(reason),n);report(0);
    });
    button(c,"Batal",false,()->report(0));
  }
  void settings(){
    page("Toko",true);LinearLayout c=card();
    txt(c,store.text("SELECT store FROM owner"),20,INK);hint(c,"Pemilik · "+store.text("SELECT username FROM owner"));
    CheckBox allow=add(c,new CheckBox(this),6);allow.setText("Izinkan penjualan stok minus");allow.setChecked(store.number("SELECT negative FROM owner")==1);
    allow.setOnCheckedChangeListener((v,checked)->safe(()->store.sql("UPDATE owner SET negative=?",checked?1:0)));
    button(c,"Keluar dan kunci",false,this::auth);
    LinearLayout data=card();txt(data,"Data lokal",19,INK);hint(data,"Simpan backup sebelum mengganti HP atau menghapus aplikasi. Data tidak disinkronkan dengan komputer.");
    button(data,"Buat backup",true,()->backup(true));button(data,"Pulihkan backup",false,()->backup(false));
    hint(body,"Bizni Kasir 0.2.0 · SQLite · Tanpa internet");
  }
  void backup(boolean save){
    page(save?"Buat backup":"Pulihkan backup",false);
    LinearLayout c=card();
    hint(c,save?"Simpan file di media terpisah. Gunakan kata sandi minimal 8 karakter. Tanpa kata sandi, backup tidak dapat dibuka.":"Pilih backup Bizni Kasir Android di toko kosong. Pengguna dan PIN perangkat ini tetap berlaku.");
    EditText key=field(c,"Kata sandi backup","",3),again=save?field(c,"Ulangi kata sandi","",3):null;
    button(c,save?"Pilih lokasi":"Pilih file",true,()->{
      String secret=key.getText().toString();require(secret.length()>=8,"Minimal 8 karakter.");
      if(save){
        require(secret.equals(again.getText().toString()),"Kata sandi berbeda.");
        background(()->{pendingFile=store.backup(secret);return null;},()->startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE,"Bizni-"+System.currentTimeMillis()+".bzk"),71));
      }else{
        password=secret;startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),72);
      }
    });
    button(foot,"Kembali",false,this::settings);
  }
  protected void onActivityResult(int code,int result,Intent data){
    super.onActivityResult(code,result,data);
    if(!logged||result!=RESULT_OK||data==null||data.getData()==null){pendingFile=null;password="";return;}
    final Uri uri=data.getData();final byte[] bytes=pendingFile;final String key=password;
    pendingFile=null;password="";
    background(()->{
      if(code==71&&bytes!=null){
        try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")){out.write(bytes);}
      }else if(code==72&&!key.isEmpty()){
        try(InputStream in=getContentResolver().openInputStream(uri);ByteArrayOutputStream buf=new ByteArrayOutputStream()){
          byte[] block=new byte[8192];int size;
          while((size=in.read(block))!=-1){require(buf.size()+size<=16000028,"Backup terlalu besar.");buf.write(block,0,size);}
          store.restore(buf.toByteArray(),key);
        }
      }else throw new IOException();
      return null;
    },()->{settings();Toast.makeText(this,code==71?"Backup tersimpan":"Data dipulihkan",Toast.LENGTH_LONG).show();});
  }
}
