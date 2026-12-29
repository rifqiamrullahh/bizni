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
  static final int RED=0xffbb1833, INK=0xff162237, MUTED=0xff516078, BG=0xfff4f6fa, WHITE=Color.WHITE, GREEN=0xff086c55;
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
  String invoice(long id){
    String ref=store.text("SELECT coalesce(max(receipt),'') FROM references_lan JOIN sales USING(token) WHERE sales.id=?",""+id);
    if(!ref.isEmpty())return ref;
    return String.format(Locale.ROOT,"BZ-%06d",id);}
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
    LinearLayout b=box(body,false);GradientDrawable panel=shape(WHITE,18);panel.setStroke(dp(1),Ui.LINE);b.setBackground(panel);b.setPadding(dp(14),dp(14),dp(14),dp(8));
    ((LinearLayout.LayoutParams)b.getLayoutParams()).bottomMargin=dp(12);return b;
  }
  TextView txt(LinearLayout p,String s,int size,int color){
    TextView t=add(p,new TextView(this),6);t.setText(s);t.setTextSize(size);t.setTextColor(color);t.setLineSpacing(dp(1),1.04f);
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
    b.setBackground(Ui.surface(this,primary?RED:Ui.SOFT,0,13));
    b.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));Ui.style(this,b,s,primary);
    b.setOnClickListener(v->safe(action));return b;
  }
  EditText field(LinearLayout p,String label,String value,int kind){
    TextView title=txt(p,label,14,INK);EditText e=add(p,new EditText(this),12);e.setId(View.generateViewId());e.setTag(label);title.setLabelFor(e.getId());
    e.setSingleLine();e.setTextSize(16);e.setHint(label);e.setTextColor(INK);e.setHintTextColor(MUTED);
    e.setInputType(kind==1?InputType.TYPE_CLASS_NUMBER:kind==2?InputType.TYPE_CLASS_NUMBER|InputType.TYPE_NUMBER_VARIATION_PASSWORD:kind==3?InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD:InputType.TYPE_CLASS_TEXT);
    e.setFilters(new InputFilter[]{new InputFilter.LengthFilter(kind==2?6:kind==1?15:100)});
    Ui.input(this,e);e.setMinHeight(dp(50));e.setPadding(dp(12),dp(8),dp(12),dp(8));e.setText(value);return e;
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
  SyncStatus syncStatus;
  LinearLayout panes,navBar;
  boolean wide(){return getResources().getConfiguration().screenWidthDp>=700;}
  LinearLayout pane(ScrollView view,float weight){
    panes.addView(view,new LinearLayout.LayoutParams(0,-1,weight));
    LinearLayout content=new LinearLayout(this);content.setOrientation(1);
    content.setPadding(dp(12),dp(12),dp(12),dp(16));view.addView(content);
    view.setClipToPadding(false);view.setVerticalScrollBarEnabled(false);return content;
  }
  LinearLayout second(float weight){
    body.setPadding(dp(14),dp(14),dp(5),dp(12));
    LinearLayout other=pane(new ScrollView(this),weight);other.setPadding(dp(5),dp(14),dp(14),dp(12));spacing();return other;
  }
  void spacing(){
    int width=getResources().getConfiguration().screenWidthDp;
    int max=logged?(panes.getChildCount()>1?1280:740):460;
    int pad=dp(Math.max(0,(width-max)/2));
    panes.setPadding(pad,0,pad,0);foot.setPadding(pad+dp(12),dp(5),pad+dp(12),0);
  }
  void page(String name,boolean nav){
    if(syncStatus!=null){syncStatus.close();syncStatus=null;}
    if(getCurrentFocus()!=null)getSystemService(InputMethodManager.class).hideSoftInputFromWindow(getCurrentFocus().getWindowToken(),0);
    screen=name;navBar=null;shell.removeAllViews();
    Ui.header(this,nav);
    if(nav&&(name.equals("Kasir")||name.equals("Beranda")))syncStatus=new SyncStatus(this);
    alert=txt(shell,"",15,RED);alert.setBackgroundColor(Ui.PALE);alert.setPadding(dp(16),dp(8),dp(16),dp(8));
    alert.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);alert.setVisibility(View.GONE);
    panes=new LinearLayout(this);shell.addView(panes,new LinearLayout.LayoutParams(-1,0,1));
    scroll=new ScrollView(this);body=pane(scroll,1f);
    foot=box(shell,false);foot.setBackgroundColor(WHITE);spacing();
    if(nav){Ui.navigation(this);navBar=shell.findViewWithTag("bottom-nav");}
    if(!logged){
      scroll.setFillViewport(true);body.setGravity(Gravity.CENTER_VERTICAL);
      txt(body,name,26,INK);
    }
  }
  @Override public void onConfigurationChanged(android.content.res.Configuration c){
    super.onConfigurationChanged(c);if(shell==null||panes==null)return;
    spacing();
    if(!busy&&logged&&(wide()!=(panes.getChildCount()>1))){
      if(screen.equals("Beranda"))safe(()->Home.show(this));
      else if(screen.equals("Kasir")){
        EditText term=shell.findViewWithTag("Cari atau pindai barcode");
        String q=term==null?"":val(term);
        safe(()->{pos();EditText updated=shell.findViewWithTag("Cari atau pindai barcode");if(updated!=null)updated.setText(q);});
      }
    }
  }
  void route(String tab){
    if(!logged||backupOnly){auth();return;}
    if(tab.equals("Beranda"))Home.show(this);else if(tab.equals("Kasir"))pos();else if(tab.equals("Barang"))catalog(false);else if(tab.equals("Laporan"))report(0);else settings();
  }
  public void onCreate(Bundle state){
    super.onCreate(state);store=new Store(this);shell=new LinearLayout(this);shell.setOrientation(1);shell.setBackgroundColor(BG);
    shell.setOnApplyWindowInsetsListener((v,i)->{v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;});
    getWindow().setStatusBarColor(WHITE);
    getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
    shell.getViewTreeObserver().addOnGlobalLayoutListener(()->{
      if(navBar==null)return;
      Rect r=new Rect();shell.getWindowVisibleDisplayFrame(r);
      boolean keyboard=getWindow().getDecorView().getRootView().getHeight()-r.bottom>dp(120);
      boolean shortScreen=getResources().getConfiguration().screenHeightDp<440;
      navBar.setVisibility(keyboard?View.GONE:View.VISIBLE);
      if(syncStatus!=null)syncStatus.strip.setVisibility(keyboard||shortScreen?View.GONE:View.VISIBLE);
    });
    setContentView(shell);auth();AutoSync.start(this);DailyBackup.resume(this);
  }
  public void onStop(){unregisterReceiver(refreshWifi);Lan lan=session;if(lan!=null)lan.stop();lastPause=SystemClock.elapsedRealtime();super.onStop();}
  public void onResume(){super.onResume();if(logged&&!busy&&lastPause>0&&SystemClock.elapsedRealtime()-lastPause>300000)auth();}
  public void onDestroy(){if(syncStatus!=null)syncStatus.close();worker.shutdown();if(!busy)store.close();super.onDestroy();}
  public void onBackPressed(){
    if(busy)return;
    if(backupOnly){auth();return;}
    if(logged&&screen.equals("Lisensi Bizni")){settings();return;}
    if(logged&&screen.equals("Beranda")){auth();return;}
    if(logged&&screen.equals("Kasir")&&store.owner()){Home.show(this);return;}
    if(logged&&screen.equals("Laba rugi")){report(0);return;}
    if(logged&&screen.equals("Riwayat HP kasir")){new SyncHistory(this).list();return;}
    if(logged&&screen.equals("Riwayat sinkronisasi")){settings();return;}
    if(logged&&store.satellite()&&!store.cashier()){auth();return;}
    if(logged&&!store.cashier()){if(screen.equals("Barang"))auth();else catalog(false);return;}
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
  boolean backupOnly;
  void auth(){
    store.logout();logged=false;backupOnly=false;password="";pendingFile=null;
    if(!License.active(this)){License.show(this);return;}
    loginForm(false);
  }
  void loginForm(boolean restricted){
    backupOnly=restricted;
    boolean init=store.number("SELECT count(*) FROM owner")==0;
    require(!restricted||!init,"Belum ada toko.");
    page(restricted?"Backup pemilik":init?"Buat toko":"Masuk ke toko",false);
    LinearLayout c=card();hint(c,init?"Data tersimpan di perangkat ini. Tidak perlu akun online.":store.text("SELECT store FROM owner"));
    EditText name=init?field(c,"Nama toko","",0):null,user=field(c,"Nama pengguna","",0),pin=field(c,"PIN 6 angka","",2),confirm=init?field(c,"Ulangi PIN","",2):null;
    Runnable submit=()->{
      String owner=val(user),secret=val(pin),shop=init?val(name):"";
      if(init)require(secret.equals(val(confirm)),"Konfirmasi PIN berbeda.");
      background(()->{
        if(!restricted)require(License.active(this),"Aktifkan lisensi terlebih dahulu.");
        if(init)store.setup(shop,owner,secret);else store.login(owner,secret);
        if(restricted&&!store.owner()){store.logout();throw new IllegalArgumentException("Hanya pemilik yang dapat membuat backup.");}
        return null;
      },()->{logged=true;if(restricted){backup(true);return;}askAlerts();if(store.owner())Home.show(this);else if(store.cashier())pos();else if(store.inventory())catalog(false);else settings();});
    };
    button(c,restricted?"Masuk untuk backup":init?"Buat toko & masuk":"Masuk",true,submit);if(restricted)button(c,"Kembali ke aktivasi",false,this::auth);enter(init?confirm:pin,submit);
    hint(body,"Bizni Kasir 1.0.0 · Offline");
  }
  void stockReview(int offset){
    store.permit(store.inventory());page("Pantau stok",false);
    LinearLayout c=card();txt(c,store.location(),19,INK);
    long low=store.number("SELECT count(*) FROM products WHERE stock<=reorder");
    hint(c,"Minus "+store.number("SELECT count(*) FROM products WHERE stock<0")+" · Habis "+store.number("SELECT count(*) FROM products WHERE stock=0")+" · Menipis "+store.number("SELECT count(*) FROM products WHERE stock>0 AND stock<=reorder"));
    if(store.manager()){
      txt(c,"Nilai stok positif  "+rp(store.number("SELECT coalesce(sum(cost*stock),0) FROM products WHERE stock>0")),18,INK);
      hint(c,"Harga modal terakhir · "+store.number("SELECT count(*) FROM products WHERE stock>0 AND cost=0")+" SKU tanpa modal");
    }
    button(c,"Stok opname",false,()->batch(false));
    button(c,"Pembelian supplier",false,()->contacts(true));
    txt(body,low+" SKU perlu perhatian",18,low>0?RED:GREEN);
    try(Cursor x=store.query("SELECT id,sku,name,stock,reorder FROM products WHERE stock<=reorder ORDER BY stock,name,id LIMIT 40 OFFSET ?",""+offset)){
      while(x.moveToNext()){
        long id=x.getLong(0);
        button(body,x.getString(2)+" · "+x.getString(1)+"\nStok "+x.getLong(3)+"  /  Batas "+x.getLong(4),false,()->product(id));
      }
    }
    if(offset>0)button(body,"Sebelumnya",false,()->stockReview(offset-40));
    if(offset+40<low)button(body,"Berikutnya",false,()->stockReview(offset+40));
    button(foot,"Kembali ke barang",false,()->catalog(false));
  }
  void product(long id){
    page(id==0?"Tambah barang":"Ubah barang",false);LinearLayout c=card();
    String code="",title="",price="",cost="",stock="0",limit="",min="",bulk="",member="";
    if(id>0)try(Cursor x=store.query("SELECT sku,name,price,cost,stock,reorder,bulk_qty,bulk_price,member_price FROM products WHERE id=?",""+id)){
      x.moveToFirst();code=x.getString(0);title=x.getString(1);price=x.getString(2);cost=x.getString(3);stock=x.getString(4);limit=x.getString(5);min=x.getString(6);bulk=x.getString(7);member=x.getString(8);
    }
    EditText name=field(c,"Nama barang",title,0),sku=field(c,"SKU atau barcode",code,0),sale=field(c,"Harga jual",price,1),base=field(c,"Harga modal",cost,1);
    EditText initial=id==0?field(c,"Stok awal","",1):null;
    EditText reorder=field(c,"Batas stok menipis",limit,1);
    LinearLayout rates=card();txt(rates,"Harga khusus",18,INK);
    hint(rates,"Opsional · Harga terendah berlaku per SKU. Isi 0 untuk menonaktifkan.");
    EditText threshold=field(rates,"Minimal unit grosir",min,1),wholesale=field(rates,"Harga grosir per unit",bulk,1),club=field(rates,"Harga member per unit",member,1);
    if(id!=0){
      txt(c,"Stok saat ini · "+stock,17,INK);
      button(c,"Barang masuk atau koreksi",false,()->adjust(id));
      button(c,"Riwayat stok",false,()->moves(id));
    }
    button(foot,"Simpan barang",true,()->{
      store.saveProduct(id,val(sku),val(name),num(sale,1000000000),num(base,1000000000),id==0?num(initial,1000000):0,num(reorder,1000000),num(threshold,1000000),num(wholesale,1000000000),num(club,1000000000));
      catalog(false);
    });
    button(body,"Batal",false,()->catalog(false));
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
    try(Cursor x=store.query("SELECT at,qty,reason FROM moves WHERE branch=(SELECT id FROM branches WHERE active=1) AND product=? ORDER BY id DESC LIMIT 100",""+id)){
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
    try(Cursor x=store.query("SELECT id,name,sku,price,stock,reorder,bulk_qty,bulk_price,member_price FROM products WHERE name LIKE ? OR sku LIKE ? ORDER BY (sku=?) DESC,name COLLATE NOCASE,id LIMIT 31 OFFSET ?",like,like,term,""+offset)){
      int n=0;
      while(x.moveToNext()&&n++<30){
        long id=x.getLong(0),stock=x.getLong(4);
        Button b=button(list,x.getString(1)+" · "+rp(x.getLong(3))+"\n"+x.getString(2)+"   /   Stok "+stock+(x.getLong(7)>0?"\nGrosir ≥ "+x.getLong(6)+" · "+rp(x.getLong(7)):"")+(x.getLong(8)>0?"\nMember · "+rp(x.getLong(8)):""),false,()->{if(selling)addItem(id);else product(id);});
        b.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);b.setPadding(dp(14),dp(11),dp(14),dp(11));
        b.setBackground(Ui.surface(this,WHITE,Ui.LINE,14));b.setCompoundDrawablePadding(dp(8));
        b.setCompoundDrawables(null,null,Ui.icon(this,selling?"plus":"right",RED,21),null);
        if(stock<=x.getLong(5))b.setTextColor(RED);
      }
      if(n==0)hint(list,"Barang tidak ditemukan.");
      if(offset>0)button(list,"Sebelumnya",false,()->{results(list,term,selling,offset-30);scroll.scrollTo(0,0);});
      if(n>30)button(list,"Berikutnya",false,()->{results(list,term,selling,offset+30);scroll.scrollTo(0,0);});
    }
  }
  void catalog(boolean selling){
    if(!selling){page("Barang",true);button(body,"Pantau stok · "+store.number("SELECT count(*) FROM products WHERE stock<=reorder")+" SKU",false,()->stockReview(0));button(foot,"Tambah barang",true,()->product(0));}
    LinearLayout c=card();EditText term=field(c,selling?"Cari atau pindai barcode":"Cari nama atau SKU","",0);
    Ui.leading(this,term,"search",MUTED);
    if(selling){
      LinearLayout row=box(c,true);
      c.removeView(term);row.addView(term,new LinearLayout.LayoutParams(0,dp(50),1f));
      ImageButton scan=new ImageButton(this);scan.setContentDescription("Pindai kamera");
      scan.setImageDrawable(Ui.icon(this,"scan",RED,26));scan.setBackground(Ui.surface(this,Ui.PALE,0,13));
      scan.setOnClickListener(v->safe(this::scan));LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(dp(50),dp(50));lp.leftMargin=dp(8);row.addView(scan,lp);
      ((LinearLayout.LayoutParams)row.getLayoutParams()).bottomMargin=dp(7);
    }
    LinearLayout list=box(c,false);
    if(selling&&!wide()){
      body.removeView(c);body.addView(c,0);
      c.removeView(list);body.addView(list);
    }
    Runnable refresh=()->{
      if(selling&&!wide()){
        View cart=shell.findViewWithTag("cart-card");if(cart!=null)cart.setVisibility(val(term).isEmpty()?View.VISIBLE:View.GONE);
      }
      results(list,val(term),selling,0);
    };
    watch(term,()->safe(refresh));
    enter(term,()->{
      if(!selling){refresh.run();return;}
      long id=store.number("SELECT coalesce(max(id),0) FROM products WHERE sku=?",val(term));
      if(id>0)addItem(id);else{refresh.run();error("Barcode tidak ditemukan. Pilih barang dari hasil pencarian.");}
    });
    refresh.run();
  }
  String difference(long n){return n==0?"Kas sesuai":n<0?"Kurang "+rp(-n):"Lebih "+rp(n);}
  void shifts(){
    store.permit(store.cashier());page("Shift kasir",false);
    LinearLayout c=card();long id=store.shift();
    if(id==0){
      txt(c,store.user+" · "+store.location(),18,INK);
      EditText start=field(c,"Modal awal (Rp)","",1);
      button(c,"Buka shift",true,()->{
        require(!val(start).isEmpty(),"Masukkan modal awal, termasuk jika nol.");
        store.openShift(num(start,999999999999L));pos();
      });
    }else{
      String key=""+id;
      String operator=store.text("SELECT operator FROM shifts WHERE id=?",key);
      txt(c,"#"+id+" · "+operator,18,INK);
      hint(c,"Dibuka "+time(store.number("SELECT opened FROM shifts WHERE id=?",key)));
      if(store.manager()||operator.equals(store.user)){
        long expected=store.expected(id);
        hint(c,"Modal awal  "+rp(store.number("SELECT opening FROM shifts WHERE id=?",key)));
        try(Cursor r=store.query("SELECT CASE WHEN label LIKE 'Jual %' THEN 'Penjualan' ELSE label END AS jenis,sum(cash) FROM drawer WHERE session=? GROUP BY jenis",key)){
          while(r.moveToNext())hint(c,r.getString(0)+"  "+rp(r.getLong(1)));
        }
        hint(c,"Transfer di luar laci  "+rp(store.number("SELECT coalesce(sum(bank),0) FROM drawer WHERE session=?",key)));
        txt(c,"Kas seharusnya  "+rp(expected),19,INK);
        EditText actual=field(c,"Uang fisik di laci (Rp)","",1);
        TextView delta=txt(c,"",17,GREEN);
        watch(actual,()->{
          long diff=num(actual,999999999999999L)-expected;
          delta.setText(val(actual).isEmpty()?"":difference(diff));delta.setTextColor(diff==0?GREEN:RED);
        });
        button(c,"Tutup shift",true,()->{
          require(!val(actual).isEmpty(),"Hitung dan isi uang fisik.");
          long n=num(actual,999999999999999L);
          new AlertDialog.Builder(this).setTitle("Tutup shift #"+id+"?").setMessage("Uang fisik "+rp(n)+"\n"+difference(n-expected))
            .setNegativeButton("Kembali",null).setPositiveButton("Tutup shift",(d,i)->safe(()->{store.closeShift(id,n);shifts();})).show();
        });
      }else hint(c,"Minta kasir tersebut atau manajer menutup shift.");
    }
    hint(body,"Riwayat di HP ini · 30 shift terakhir di "+store.location());
    try(Cursor r=store.query("SELECT id,operator,opened,closed,opening,expected,actual,closer FROM shifts WHERE closed IS NOT NULL AND branch=? AND (operator=? OR ?='1') ORDER BY id DESC LIMIT 30",""+store.branch(),store.user,store.manager()?"1":"0")){
      while(r.moveToNext()){
        LinearLayout h=card();long diff=r.getLong(6)-r.getLong(5);
        txt(h,"#"+r.getLong(0)+" · "+r.getString(1)+" · "+difference(diff),17,diff==0?GREEN:RED);
        hint(h,time(r.getLong(2))+"\nDitutup "+r.getString(7)+" · "+time(r.getLong(3))+"\nModal "+rp(r.getLong(4))+" · Seharusnya "+rp(r.getLong(5))+" · Fisik "+rp(r.getLong(6)));
      }
    }
    button(foot,"Kembali ke kasir",false,this::pos);
  }
  void held(){
    page("Transaksi tertahan",false);
    hint(body,"Harga mengikuti katalog saat dilanjutkan. Periksa lagi sebelum membayar.");
    try(Cursor x=store.query("SELECT h.id,label,at,operator,sum(qty) FROM held h JOIN held_items ON ticket=h.id WHERE branch=? GROUP BY h.id ORDER BY h.id DESC",""+store.branch())){
      while(x.moveToNext()){
        long id=x.getLong(0);LinearLayout c=card();
        txt(c,"#"+id+" · "+x.getString(1)+" · "+x.getLong(4)+" unit",17,INK);
        hint(c,x.getString(3)+" · "+time(x.getLong(2)));
        try(Cursor r=store.query("SELECT sku,qty FROM held_items WHERE ticket=?",""+id)){
          while(r.moveToNext())hint(c,r.getString(0)+" × "+r.getLong(1));
        }
        button(c,"Lanjutkan",true,()->{store.resumeCart(id);pos();});
        button(c,"Hapus",false,()->new AlertDialog.Builder(this).setMessage("Hapus transaksi tertahan #"+id+"?")
          .setNegativeButton("Batal",null).setPositiveButton("Hapus",(d,i)->safe(()->{
            store.permit(store.manager()||store.user.equals(store.text("SELECT operator FROM held WHERE id=?",""+id)));
            store.sql("DELETE FROM held WHERE id=?",id);pos();
          })).show());
      }
    }
    button(foot,"Kembali",false,this::pos);
  }
  void pos(){
    store.permit(store.cashier());page("Kasir",true);

    if(store.number("SELECT count(*) FROM products")==0){
      if(!store.inventory()){hint(body,"Tambahkan barang di HP utama lalu sinkronkan.");return;}
      LinearLayout c=card();txt(c,"Mulai berjualan",20,INK);hint(c,"Masukkan nama, harga dan stok barang pertama.");
      button(c,"Tambah barang",true,()->product(0));if(store.owner())button(c,"Pulihkan backup",false,()->backup(false));return;
    }
    LinearLayout main=body;
    if(wide()){catalog(true);body=second(1.08f);}
    LinearLayout c=card();c.setTag("cart-card");long count=store.number("SELECT coalesce(sum(qty),0) FROM cart");
    LinearLayout actions=box(c,true);
    button(actions,store.shift()==0?"Buka shift":"Shift · "+store.text("SELECT operator FROM shifts WHERE closed IS NULL"),false,this::shifts);
    long waiting=store.number("SELECT count(*) FROM held WHERE branch=?",""+store.branch());
    if(waiting>0)button(actions,"Tertahan ("+waiting+")",false,this::held);
    TextView cartTitle=txt(c,"Keranjang · "+count+" unit",18,INK);Ui.leading(this,cartTitle,"cart",RED);
    if(count==0)hint(c,"Pilih barang atau pindai barcode untuk memulai.");
    try(Cursor x=store.query("SELECT product,name,"+Store.TIER+",qty,stock,cut,price"+Store.BASKET+" ORDER BY product","0")){
      while(x.moveToNext()){
        long id=x.getLong(0),price=x.getLong(2),qty=x.getLong(3),stock=x.getLong(4),cut=x.getLong(5);
        LinearLayout title=box(c,true);title.setPadding(0,dp(7),0,0);
        txt(title,x.getString(1),17,INK);txt(title,rp((price-cut)*qty),17,INK).setGravity(Gravity.END);
        txt(c,(price<x.getLong(6)?"Grosir · ":"")+rp(price)+"/unit   ·   Sisa stok "+(stock-qty),14,stock<qty?RED:MUTED);
        LinearLayout r=box(c,true);
        button(r,"−",false,()->{store.quantity(id,qty-1);pos();});
        button(r,""+qty,false,()->{
          EditText entry=new EditText(this);entry.setInputType(InputType.TYPE_CLASS_NUMBER);entry.setText(""+qty);entry.selectAll();
          new AlertDialog.Builder(this).setTitle("Jumlah unit").setView(entry).setNegativeButton("Batal",null)
            .setPositiveButton("Simpan",(d,i)->safe(()->{require(!val(entry).isEmpty(),"Isi jumlah.");store.quantity(id,num(entry,1000000));pos();})).show();
        });
        button(r,"+",false,()->{store.quantity(id,qty+1);pos();});
        Button disc=button(r,cut==0?"Diskon":"−"+rp(cut),false,()->{
          EditText entry=new EditText(this);entry.setInputType(InputType.TYPE_CLASS_NUMBER);entry.setText(""+cut);entry.selectAll();
          new AlertDialog.Builder(this).setTitle("Diskon per unit (Rp)").setView(entry).setNegativeButton("Batal",null)
            .setPositiveButton("Simpan",(d,i)->safe(()->{store.discountItem(id,num(entry,price));pos();})).show();
        });
        ((LinearLayout.LayoutParams)disc.getLayoutParams()).weight=1.7f;disc.setTextColor(RED);
      }
    }
    LinearLayout manage=box(c,true);
    if(count>0)button(manage,"Tahan transaksi",false,()->{
      EditText label=new EditText(this);label.setHint("Nama pelanggan atau penanda");label.setSingleLine();
      new AlertDialog.Builder(this).setTitle("Tahan transaksi").setView(label).setNegativeButton("Batal",null)
        .setPositiveButton("Tahan",(d,i)->safe(()->{store.park(val(label));pos();})).show();
    });
    if(count>0)button(manage,"Kosongkan",false,()->new AlertDialog.Builder(this).setMessage("Kosongkan keranjang?").setNegativeButton("Batal",null).setPositiveButton("Ya",(d,i)->safe(()->{store.clear();pos();})).show());
    body=main;if(!wide())catalog(true);
    Button next=button(foot,"Bayar  ·  "+rp(store.subtotal()),true,this::pay);
    next.setTextSize(18);next.setMinHeight(dp(54));next.setEnabled(count>0);
    if(count==0)next.setBackground(shape(MUTED,14));
  }
  void pay(){
    if(store.shift()==0){shifts();return;}
    store.checkShift();
    long initial=store.subtotal();require(initial>0,"Keranjang kosong atau diskon melebihi harga khusus.");
    String token=store.token();page("Pembayaran",false);LinearLayout c=card();
    TextView total=txt(c,rp(initial),28,INK);
    TextView saving=hint(c,"");
    EditText amount=field(c,"Uang diterima","",1);
    TextView change=txt(c,"",17,GREEN);
    LinearLayout quick=box(c,true);long[] current={initial};
    for(long unit:new long[]{1,50000,100000}){
      Button preset=button(quick,unit==1?"Uang pas":rp(unit),false,()->{
        long target=unit==1?current[0]:unit;
        amount.setText(""+target);amount.setSelection(amount.length());
      });
      preset.setTextSize(13);
    }
    LinearLayout methods=box(c,true),more=box(c,true),split=box(c,false);
    EditText transfer=field(split,"Nominal transfer","",1);
    hint(split,"Isi uang tunai di kolom Uang diterima. Pastikan transfer sudah masuk.");
    split.setVisibility(View.GONE);
    Button[] options=new Button[Store.METHODS.length];int[] choice={0};
    EditText disc=field(c,"Diskon tambahan per nota (Rp)","",1),tax=field(c,"Pajak persen","",1),note=field(c,"Pelanggan atau catatan","",0);
    List<Long> ids=new ArrayList<>();List<String> names=new ArrayList<>();
    ids.add(0L);names.add("Umum");
    try(Cursor x=store.query("SELECT id,name,phone,member FROM parties WHERE kind='Pelanggan' ORDER BY name")){
      while(x.moveToNext()){ids.add(x.getLong(0));names.add(x.getString(1)+" · "+x.getString(2)+(x.getInt(3)==1?" · Member":""));}
    }
    hint(c,"Pelanggan");Spinner customer=choose(c,names);
    if(!store.satellite())button(c,"Pelanggan baru",false,()->{
      EditText entry=new EditText(this);entry.setHint("Nama pelanggan");
      new AlertDialog.Builder(this).setTitle("Tambah pelanggan").setView(entry).setNegativeButton("Batal",null)
        .setPositiveButton("Tambah",(dlg,which)->safe(()->{
          String n=val(entry);ids.add(store.party("Pelanggan",n,""));names.add(n);
          ((ArrayAdapter)customer.getAdapter()).notifyDataSetChanged();customer.setSelection(ids.size()-1);
        })).show();
    });
    TextView explain=hint(c,"");
    Runnable calc=()->{
      try{
        long sub=store.subtotal(ids.get(Math.max(0,customer.getSelectedItemPosition())));
        saving.setText(sub<initial?"Hemat member "+rp(initial-sub):"");
        long sum=Store.total(sub,num(disc,sub),num(tax,100));
        current[0]=sum;total.setText(rp(sum));
        long bank=choice[0]==4?num(transfer,sum):0;
        long diff=choice[0]==0||choice[0]==4?num(amount,999999999999999L)+bank-sum:0;
        change.setTextColor(diff<0?RED:GREEN);change.setText(choice[0]==3?"Dicatat sebagai piutang":choice[0]!=0&&choice[0]!=4?"Pastikan pembayaran sudah diterima":diff<0?"Kurang "+rp(-diff):"Kembali "+rp(diff));
        explain.setText(choice[0]==3?"Pilih pelanggan. Tagihan dapat dicicil melalui Toko.":choice[0]==0?"":"Pencatatan manual. Konfirmasi di perangkat pembayaran terlebih dahulu.");
      }catch(RuntimeException e){total.setText("Periksa nominal");change.setText("");}
    };
    for(int i=0;i<options.length;i++){
      final int k=i;
      options[i]=button(i<3?methods:more,Store.METHODS[i],i==0,()->{
        choice[0]=k;quick.setVisibility(k==0?View.VISIBLE:View.GONE);
        for(int j=0;j<options.length;j++){options[j].setBackground(shape(k==j?RED:0xffe9eef5,12));options[j].setTextColor(k==j?WHITE:INK);}
        split.setVisibility(k==4?View.VISIBLE:View.GONE);amount.setEnabled(k==0||k==4);amount.setText("");transfer.setText("");calc.run();
      });
    }
    customer.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener(){
      public void onItemSelected(AdapterView<?> p,View v,int i,long id){if(screen.equals("Pembayaran"))calc.run();}
      public void onNothingSelected(AdapterView<?> p){}
    });
    watch(transfer,calc);watch(amount,calc);watch(disc,calc);watch(tax,calc);calc.run();
    Runnable submit=()->{
      if(!screen.equals("Pembayaran"))return;
      long buyer=ids.get(Math.max(0,customer.getSelectedItemPosition())),sub=store.subtotal(buyer);
      long d=num(disc,sub),pct=num(tax,100),sum=Store.total(sub,d,pct);
      String method=Store.METHODS[choice[0]];
      long bank=choice[0]==4?num(transfer,sum):0;
      Store.validateBank(method,sum,bank);
      long tender=choice[0]==0||choice[0]==4?num(amount,999999999999999L)+bank:sum;
      require(tender>=sum,"Uang diterima kurang.");
      Runnable commit=()->{
        long sale=store.checkout(token,d,pct,tender,method,val(note),buyer,bank);
        returnPage="Kasir";receipt(sale);
        if(prefs().getBoolean("auto",false)){try{thermal(lastReceipt);}catch(RuntimeException e){error("Transaksi tersimpan. Periksa printer lalu cetak ulang dari nota.");}}
      };
      if(choice[0]==0)commit.run();
      else new AlertDialog.Builder(this).setMessage(choice[0]==3?"Catat piutang "+rp(sum)+"?":choice[0]==4?"Transfer "+rp(bank)+" sudah masuk?\nTunai "+rp(tender-bank)+" · Kembali "+rp(tender-sum):"Sudah menerima "+rp(sum)+" melalui "+Store.METHODS[choice[0]]+"?").setNegativeButton("Batal",null).setPositiveButton("Ya",(v,k)->safe(commit)).show();
    };
    button(foot,"Simpan transaksi",true,submit);button(c,"Kembali ke kasir",false,this::pos);enter(amount,submit);focus(amount);
  }
  String lastReceipt="";
  void receipt(long sale){
    String id=""+sale;page("Nota "+invoice(sale),false);
    LinearLayout c=card();StringBuilder b=new StringBuilder(store.text("SELECT store FROM owner")).append("\n").append(invoice(sale)).append("\n");
    boolean canceled;
    try(Cursor x=store.query("SELECT at,subtotal,discount,tax,total,paid,method,note,void_at,reason,bank FROM sales WHERE id=?",id)){
      x.moveToFirst();canceled=!x.isNull(8);
      if(canceled)b.append("DIBATALKAN · ").append(x.getString(9)).append("\n");
      try(Cursor d=store.query("SELECT operator,name FROM detail LEFT JOIN parties ON parties.id=customer WHERE sale=?",id)){
        if(d.moveToFirst()){b.append("Kasir · ").append(d.getString(0)).append("\n");if(!d.isNull(1))b.append("Pelanggan · ").append(d.getString(1)).append("\n");}
      }
      boolean credit=x.getString(6).equals("Piutang");
      long due=store.number("SELECT coalesce(max(due),0) FROM balances WHERE id=?",id);
      b.append(time(x.getLong(0))).append("\n-----------------------------\n");
      try(Cursor row=store.query("SELECT name,qty,price,cut FROM items WHERE sale=? ORDER BY id",id)){
        while(row.moveToNext()){
          if(row.getLong(3)>0)b.append("Diskon/unit ").append(rp(row.getLong(3))).append("\n");
          b.append(row.getString(0)).append("\n").append(row.getLong(1)).append(" × ").append(rp(row.getLong(2))).append(" = ").append(rp(row.getLong(1)*row.getLong(2))).append("\n");
        }
      }
      b.append("-----------------------------\nSubtotal  ").append(rp(x.getLong(1))).append("\nDiskon nota ").append(rp(x.getLong(2))).append("\nPajak     ").append(rp(x.getLong(3))).append("\nTOTAL     ").append(rp(x.getLong(4))).append("\n").append(x.getLong(10)>0?"Transfer  "+rp(x.getLong(10))+"\nTunai":x.getString(6)).append("  ").append(rp(x.getLong(5)-x.getLong(10))).append(credit?"\nSisa tagihan   ":"\nKembali   ").append(rp(credit?due:x.getLong(5)-x.getLong(4))).append("\n").append(x.getString(7)).append("\nTerima kasih");
      txt(c,canceled?"Dibatalkan":credit?"Sisa "+rp(due):"Kembali "+rp(x.getLong(5)-x.getLong(4)),22,canceled?RED:GREEN);
    }
    try(Cursor r=store.query("SELECT i.name,c.qty,c.amount,c.cash,c.reason FROM credits c JOIN items i ON c.item=i.id WHERE i.sale=? ORDER BY c.id",id)){
      while(r.moveToNext())b.append("\nRetur ").append(r.getString(0)).append(" × ").append(r.getLong(1)).append(" · ").append(rp(r.getLong(2))).append("\nDana kembali ").append(rp(r.getLong(3))).append(" · ").append(r.getString(4));
    }
    String content=(returnPage.equals("Kasir")?"":"SALINAN NOTA\n")+b.toString();lastReceipt=content;TextView receipt=txt(c,content,15,INK);receipt.setTypeface(Typeface.MONOSPACE);receipt.setTextIsSelectable(true);
    LinearLayout row=box(c,true);button(row,"Cetak / PDF",false,()->Printer.print(this,invoice(sale),content));
    button(row,"Bagikan",false,()->startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,content),"Bagikan nota")));
    button(c,"Cetak Bluetooth",false,()->thermal(content));
    if(!store.satellite()&&!canceled&&returnPage.equals("Laporan"))button(c,"Retur per barang",false,()->returns(sale));
    if(!store.satellite()&&!canceled&&returnPage.equals("Laporan")&&store.number("SELECT count(*) FROM credits JOIN items ON credits.item=items.id WHERE sale=?",id)==0)button(c,"Batalkan transaksi",false,()->{
      EditText why=new EditText(this);why.setHint("Alasan pembatalan");
      new AlertDialog.Builder(this).setTitle("Batalkan nota dan kembalikan stok?").setMessage("Pengembalian uang dilakukan manual.").setView(why)
        .setNegativeButton("Kembali",null).setPositiveButton("Batalkan nota",(d,k)->safe(()->{store.cancel(sale,val(why));receipt(sale);})).show();
    });
    button(foot,returnPage.equals("Kasir")?"Transaksi baru":returnPage.equals("Beranda")?"Kembali ke beranda":"Kembali ke laporan",true,()->route(returnPage));
  }
  void report(int offset){
    store.permit(store.manager());page("Laporan",true);
    button(body,"Laba rugi · Pilih periode",false,()->Profit.month(this,0));
    Calendar day=Calendar.getInstance();day.add(Calendar.DATE,offset);day.set(Calendar.HOUR_OF_DAY,0);day.set(Calendar.MINUTE,0);day.set(Calendar.SECOND,0);day.set(Calendar.MILLISECOND,0);
    String from=""+day.getTimeInMillis();String title=new SimpleDateFormat("dd MMM yyyy",locale).format(day.getTime());
    day.add(Calendar.DATE,1);String to=""+day.getTimeInMillis();
    LinearLayout dates=box(body,true);button(dates,"‹ Hari lalu",false,()->report(offset-1));
    button(dates,"Hari ini",false,()->report(0));button(dates,"Berikut ›",false,()->report(offset+1)).setEnabled(offset<0);
    LinearLayout c=card();txt(c,title,18,INK);
    String site=" AND branch="+store.branch();
    String where=" FROM sales WHERE void_at IS NULL AND at>=? AND at<?"+site;
    long sales=store.number("SELECT coalesce(sum(total),0)"+where,from,to),tax=store.number("SELECT coalesce(sum(tax),0)"+where,from,to);
    long expense=store.number("SELECT coalesce(sum(amount),0) FROM expenses WHERE at>=? AND at<?"+site,from,to);
    String sold=" FROM items JOIN sales ON items.sale=sales.id WHERE void_at IS NULL AND at>=? AND at<?"+site;
    long cost=store.number("SELECT coalesce(sum(qty*cost),0)"+sold,from,to);
    String ret=" FROM credits c JOIN items i ON c.item=i.id JOIN sales s ON s.id=i.sale WHERE c.at>=? AND c.at<?"+site;
    long refunded=store.number("SELECT coalesce(sum(c.amount),0)"+ret,from,to);
    long refundTax=store.number("SELECT coalesce(sum(c.vat),0)"+ret,from,to);
    long refundCost=store.number("SELECT coalesce(sum(c.qty*i.cost),0)"+ret,from,to);
    txt(c,rp(sales-refunded),26,INK);
    hint(c,"Omzet bersih · "+store.location()+"\nPenjualan "+rp(sales)+" · Retur "+rp(refunded));
    hint(c,store.number("SELECT count(*)"+where,from,to)+" transaksi · termasuk pajak "+rp(tax-refundTax));
    for(String method:Store.METHODS){
      if(Store.MIX.equals(method))continue;
      long value=store.number("SELECT coalesce(sum(total),0)"+where+" AND method=?",from,to,method);
      if(method.equals("Tunai")||method.equals("Transfer"))
        value+=store.number("SELECT coalesce(sum("+(method.equals("Tunai")?"total-bank":"bank")+"),0)"+where+" AND method=?",from,to,Store.MIX);
      hint(c,method+" · "+rp(value));
    }
    hint(c,"Cicilan diterima · "+rp(store.number("SELECT coalesce(sum(amount),0) FROM collections WHERE at>=? AND at<?"+site,from,to)));
    hint(c,"Pembelian · "+rp(store.number("SELECT coalesce(sum(qty*cost),0) FROM purchases WHERE at>=? AND at<?"+site,from,to)));
    hint(c,"Retur supplier · "+rp(store.number("SELECT coalesce(sum(r.qty*p.cost),0) FROM refunds r JOIN purchases p ON p.id=r.purchase WHERE r.at>=? AND r.at<?"+site,from,to)));
    hint(c,"Pembayaran utang · "+rp(store.number("SELECT coalesce(sum(y.amount),0) FROM payouts y JOIN purchases p ON y.purchase=p.id WHERE y.at>=? AND y.at<?"+site,from,to)));
    hint(c,"Modal terjual · "+rp(cost-refundCost)+"\nPengeluaran · "+rp(expense));
    if(store.number("SELECT count(*)"+sold+" AND cost=0",from,to)>0||store.number("SELECT count(*)"+ret+" AND i.cost=0",from,to)>0)hint(c,"Laba belum tersedia karena harga modal belum lengkap.");
    else txt(c,"Estimasi laba "+rp(sales-tax-cost-expense-refunded+refundTax+refundCost),17,GREEN);
    hint(c,"Waktu mengikuti HP. Nota batal dikeluarkan dari hari penjualan.");
    if(!store.satellite())button(c,"Catat pengeluaran hari ini",false,this::expense);
    try(Cursor x=store.query("SELECT note,amount FROM expenses WHERE at>=? AND at<?"+site+" ORDER BY id DESC",from,to)){
      while(x.moveToNext())hint(c,x.getString(0)+" · "+rp(x.getLong(1)));
    }
    txt(body,"Riwayat nota",19,INK);
    try(Cursor x=store.query("SELECT id,at,total,method,void_at FROM sales WHERE at>=? AND at<?"+site+" ORDER BY id DESC",from,to)){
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
    if(store.shift()!=0)hint(c,"Pengeluaran ini mengurangi kas shift aktif.");
    button(c,"Simpan pengeluaran",true,()->{
      long n=num(amount,999999999999L);require(n>0&&!val(reason).isEmpty(),"Isi keperluan dan nominal.");
      store.atomic(()->{
        store.sql("INSERT INTO expenses(at,note,amount) VALUES(?,?,?)",System.currentTimeMillis(),val(reason),n);
        store.recordCash("Pengeluaran · "+val(reason),-n,0);
      });report(0);
    });
    button(c,"Batal",false,()->report(0));
  }
  boolean ask(String permission,int code){
    if(checkSelfPermission(permission)==0)return false;
    requestPermissions(new String[]{permission},code);return true;
  }
  public void onRequestPermissionsResult(int code,String[] permissions,int[] result){
    super.onRequestPermissionsResult(code,permissions,result);
    if(code==83){if(logged&&store.owner()&&screen.equals("Sinkronisasi Wi-Fi"))safe(this::network);return;}
    if(!logged||!store.cashier())return;
    if(result.length==0||result[0]!=0){error("Izin ditolak. Fitur ini memerlukan izin perangkat.");return;}
    if(code==81)safe(this::scan);
    if(code==82)safe(this::bluetooth);
  }
  void scan(){
    if(ask(android.Manifest.permission.CAMERA,81))return;
    page("Pindai",false);hint(body,"Posisikan barcode mendatar di tengah kamera.");
    body.addView(new ScannerView(this),new LinearLayout.LayoutParams(-1,dp(360)));
    button(foot,"Batal",false,this::pos);
  }
  SharedPreferences prefs(){return getSharedPreferences("perangkat",MODE_PRIVATE);}
  void bluetooth(){
    if(Build.VERSION.SDK_INT>=31&&ask(android.Manifest.permission.BLUETOOTH_CONNECT,82))return;
    android.bluetooth.BluetoothAdapter adapter=android.bluetooth.BluetoothAdapter.getDefaultAdapter();
    require(adapter!=null&&adapter.isEnabled(),"Aktifkan Bluetooth dan pasangkan printer di pengaturan HP.");
    page("Printer Bluetooth",false);
    LinearLayout c=card();hint(c,"Pilih printer ESC/POS Bluetooth Classic yang sudah dipasangkan.");
    CheckBox auto=add(c,new CheckBox(this),6);auto.setText("Cetak otomatis setelah pembayaran");auto.setChecked(prefs().getBoolean("auto",false));
    auto.setOnCheckedChangeListener((v,on)->prefs().edit().putBoolean("auto",on).apply());
    CheckBox wide=add(c,new CheckBox(this),6);wide.setText("Kertas 80 mm (standar 58 mm)");wide.setChecked(prefs().getBoolean("wide",false));
    wide.setOnCheckedChangeListener((v,on)->prefs().edit().putBoolean("wide",on).apply());
    for(android.bluetooth.BluetoothDevice device:adapter.getBondedDevices()){
      String address=device.getAddress();
      button(c,device.getName()+" · "+address,address.equals(prefs().getString("printer","")),()->{
        prefs().edit().putString("printer",address).apply();bluetooth();
      });
    }
    button(c,"Uji cetak",false,()->thermal("Bizni Kasir\nUji cetak\n"+time(System.currentTimeMillis())));
    button(foot,"Kembali",false,this::settings);
  }
  void thermal(String content){
    String address=prefs().getString("printer","");
    require(!address.isEmpty(),"Pilih printer di Toko terlebih dahulu.");
    int width=prefs().getBoolean("wide",false)?48:32;
    String job=thermalText(content,width);
    sendPrint(address,job);
  }
  static String thermalText(String content,int width){
    StringBuilder print=new StringBuilder();
    for(String line:content.replace('×','x').replace('·','-').replaceAll("[^ -~\\n]","?").split("\n")){
      while(line.length()>width){print.append(line.substring(0,width)).append('\n');line=line.substring(width);}
      print.append(line).append('\n');
    }
    return print.toString()+"\n\n\n";
  }
  void sendPrint(String address,String job){
    worker.execute(()->{
      try(android.bluetooth.BluetoothSocket socket=android.bluetooth.BluetoothAdapter.getDefaultAdapter().getRemoteDevice(address)
          .createRfcommSocketToServiceRecord(UUID.fromString("00001101-0000-1000-8000-00805f9b34fb"))){
        socket.connect();OutputStream out=socket.getOutputStream();out.write(new byte[]{27,64});
        out.write(job.getBytes("US-ASCII"));out.flush();
      }catch(Exception e){runOnUiThread(()->Toast.makeText(this,"Cetak gagal. Periksa Bluetooth lalu cetak ulang dari nota.",Toast.LENGTH_LONG).show());}
    });
  }
  Spinner choose(LinearLayout pane,List<String> labels){
    Spinner picker=add(pane,new Spinner(this),12);
    picker.setMinimumHeight(dp(48));
    picker.setAdapter(new ArrayAdapter<String>(this,android.R.layout.simple_spinner_dropdown_item,labels));
    return picker;
  }
  void pinForm(String user,boolean mine){
    store.permit(store.owner());
    page(mine?"Ubah PIN pemilik":"Reset PIN karyawan",false);
    LinearLayout c=card();txt(c,user,18,INK);
    EditText pin=field(c,"PIN baru 6 angka","",2),again=field(c,"Ulangi PIN baru","",2);
    button(c,"Simpan PIN",true,()->{
      String secret=val(pin);require(secret.equals(val(again)),"Konfirmasi PIN berbeda.");
      background(()->{store.resetPin(user,secret);return null;},()->{
        Toast.makeText(this,"PIN tersimpan di HP ini",Toast.LENGTH_SHORT).show();
        if(mine)auth();else team();
      });
    });
    button(foot,"Batal",false,()->{if(mine)settings();else team();});
  }
  void team(){
    store.permit(store.owner());
    page("Karyawan",false);LinearLayout p=card();
    EditText name=field(p,"Username karyawan","",0),pin=field(p,"PIN 6 angka","",2);
    hint(p,"Peran · Kasir melayani penjualan dan piutang. Gudang mengelola barang dan supplier. Manajer dan Admin juga mengakses laporan dan pembatalan.");
    Spinner roles=choose(p,Arrays.asList(Store.ROLES));
    button(p,"Tambah karyawan",true,()->{
      String n=val(name),secret=val(pin),role=roles.getSelectedItem().toString();
      background(()->{store.staff(n,secret,role);return null;},this::team);
    });
    try(Cursor x=store.query("SELECT username,role,active FROM staff ORDER BY username")){
      while(x.moveToNext()){
        String n=x.getString(0);boolean active=x.getInt(2)==1;LinearLayout c=card();
        txt(c,n+" · "+x.getString(1),17,INK);
        button(c,"Reset PIN",false,()->pinForm(n,false));
        button(c,"Ubah peran",false,()->new AlertDialog.Builder(this).setTitle("Peran "+n).setItems(Store.ROLES,(d,i)->safe(()->{store.changeRole(n,Store.ROLES[i]);team();})).show());
        button(c,active?"Nonaktifkan":"Aktifkan",false,()->{
          store.permit(store.owner());store.sql("UPDATE staff SET active=? WHERE username=?",active?0:1,n);team();
        });
      }
    }
    button(foot,"Kembali",false,this::settings);
  }
  void contacts(boolean supplier){
    String kind=supplier?"Supplier":"Pelanggan";
    page(supplier?"Pembelian supplier":"Pelanggan & piutang",false);
    LinearLayout p=card();
    if(supplier)txt(p,"Utang cabang "+rp(store.number("SELECT coalesce(sum(due),0) FROM debts WHERE branch=?",""+store.branch())),19,RED);
    if(!supplier)txt(p,"Piutang semua cabang  "+rp(store.number("SELECT coalesce(sum(due),0) FROM balances")),20,RED);
    EditText name=field(p,"Nama "+kind,"",0),phone=field(p,"Telepon","",0);
    button(p,"Tambah "+kind,true,()->contact(store.party(kind,val(name),val(phone)),supplier));
    LinearLayout c=card();EditText search=field(c,"Cari nama atau telepon","",0);LinearLayout list=box(c,false);
    Runnable show=()->{
      list.removeAllViews();String q="%"+val(search)+"%";
      try(Cursor x=store.query("SELECT id,name,phone,(SELECT coalesce(sum(due),0) FROM balances WHERE customer=parties.id) AS unpaid,member FROM parties WHERE kind=? AND (name LIKE ? OR phone LIKE ?) ORDER BY unpaid DESC,name",kind,q,q)){
        while(x.moveToNext()){
          long id=x.getLong(0);
          button(list,x.getString(1)+" · "+x.getString(2)+(x.getInt(4)==1?" · Member":"")+(supplier?"":"\nPiutang "+rp(x.getLong(3))),false,()->contact(id,supplier));
        }
      }
    };
    watch(search,show);show.run();button(foot,"Kembali",false,this::settings);
  }
  void invoiceForm(long supplier){
    store.permit(store.inventory());
    long site=store.branch();
    page("Faktur pembelian",false);
    LinearLayout c=card();
    txt(c,store.text("SELECT name FROM parties WHERE id=?",""+supplier)+" · "+store.location(),18,INK);
    EditText ref=field(c,"Nomor faktur","",0);
    CheckBox debt=add(c,new CheckBox(this),6);debt.setText("Pembelian tempo");
    LinearLayout terms=box(c,false);EditText deadline=field(terms,"Jatuh tempo (opsional)","",0);
    terms.setVisibility(View.GONE);debt.setOnCheckedChangeListener((v,on)->terms.setVisibility(on?View.VISIBLE:View.GONE));
    LinearLayout entry=card();
    EditText sku=field(entry,"Cari nama atau pindai SKU","",0);
    LinearLayout matches=box(entry,false);
    EditText qty=field(entry,"Jumlah beli","",1),cost=field(entry,"Harga beli satuan","",1);
    TextView info=hint(entry,"");
    Map<String,Store.Line> lines=new LinkedHashMap<>();
    String[] saved=store.readInvoice(site,supplier,lines);
    if(saved!=null){
      ref.setText(saved[0]);debt.setChecked(saved[1]!=null);deadline.setText(saved[1]);
      hint(c,"Draf dipulihkan. Periksa harga dan jumlah sebelum menyimpan.");
    }
    Runnable persist=()->store.saveInvoice(site,supplier,lines.values(),val(ref),debt.isChecked()?val(deadline):null);
    watch(ref,()->safe(persist));watch(deadline,()->safe(persist));
    debt.setOnCheckedChangeListener((v,on)->{terms.setVisibility(on?View.VISIBLE:View.GONE);safe(persist);});
    LinearLayout list=box(body,false);
    TextView summary=txt(foot,"",17,INK);
    Runnable refresh=new Runnable(){
      public void run(){
        list.removeAllViews();long total=0;
        for(Store.Line line:lines.values()){
          long value=line.units*line.cost;total=Math.addExact(total,value);
          LinearLayout row=box(list,false);
          txt(row,store.text("SELECT coalesce(max(name),'SKU berubah, periksa ulang') FROM products WHERE sku=?",line.sku)+" · "+line.sku,16,INK);
          hint(row,line.units+" × "+rp(line.cost)+" = "+rp(value));
          LinearLayout actions=box(row,true);
          button(actions,"Ubah",false,()->{
            sku.setText(line.sku);qty.setText(""+line.units);cost.setText(""+line.cost);focus(qty);
          });
          button(actions,"Hapus",false,()->{lines.remove(line.sku);persist.run();run();});
        }
        summary.setText(lines.size()+" SKU · "+rp(total));
      }
    };
    refresh.run();
    watch(sku,()->safe(()->{
      matches.removeAllViews();String q=val(sku);info.setText("");cost.setText("");
      if(q.isEmpty())return;
      try(Cursor x=store.query("SELECT sku,name,cost,stock FROM products WHERE sku LIKE ? OR name LIKE ? ORDER BY (sku=?) DESC,name LIMIT 6","%"+q+"%","%"+q+"%",q)){
        while(x.moveToNext()){
          String code=x.getString(0);
          if(q.equalsIgnoreCase(code)){
            info.setText(x.getString(1)+" · Stok "+x.getLong(3));
            if(x.getLong(2)>0)cost.setText(x.getString(2));
            break;
          }
          button(matches,x.getString(1)+" · "+code,false,()->{sku.setText(code);focus(qty);});
        }
      }
    }));
    Runnable addLine=()->{
      String code=store.text("SELECT coalesce(max(sku),'') FROM products WHERE sku=?",val(sku));
      require(!code.isEmpty(),"Pilih barang dari katalog.");
      Store.Line line=new Store.Line(code,num(qty,1000000),num(cost,1000000000));
      require(lines.containsKey(code)||lines.size()<500,"Maksimal 500 SKU per faktur.");
      lines.put(code,line);persist.run();refresh.run();sku.setText("");qty.setText("");cost.setText("");focus(sku);
    };
    enter(sku,()->focus(qty));enter(qty,()->focus(cost));enter(cost,addLine);
    button(entry,"Tambah / perbarui barang",false,addLine);
    hint(entry,"SKU yang sama mengganti baris sebelumnya. Harga modal mengikuti pembelian terakhir.");
    button(foot,"Simpan pembelian",true,()->{
      require(val(sku).isEmpty()&&val(qty).isEmpty()&&val(cost).isEmpty(),"Tambahkan baris yang sedang diisi dahulu.");
      require(!lines.isEmpty(),"Tambahkan barang dahulu.");
      new AlertDialog.Builder(this).setTitle("Terima barang di "+store.location()+"?")
        .setMessage(summary.getText()+"\n"+(debt.isChecked()?"Tempo":"Lunas")+" · "+val(ref))
        .setNegativeButton("Periksa lagi",null).setPositiveButton("Simpan",(d,i)->safe(()->{
          store.finishInvoice(site,supplier,new ArrayList<>(lines.values()),val(ref),debt.isChecked()?val(deadline):null);
          contact(supplier,true);
        })).show();
    });
    hint(entry,"Baris yang ditambahkan tersimpan otomatis di HP ini. Isian yang belum ditambahkan tidak tersimpan.");
    button(body,"Kembali ke supplier",false,()->contact(supplier,true));
    button(body,"Hapus draf",false,()->new AlertDialog.Builder(this).setMessage("Hapus semua baris draf pembelian ini?").setNegativeButton("Batal",null).setPositiveButton("Hapus",(d,i)->safe(()->{store.dropInvoice(site,supplier);contact(supplier,true);})).show());
  }
  void contact(long id,boolean supplier){
    String key=""+id;
    page(store.text("SELECT name FROM parties WHERE id=?",key),false);
    if(supplier){
      LinearLayout p=card();
      hint(p,"Sisa utang di cabang ini · "+rp(store.number("SELECT coalesce(sum(due),0) FROM debts WHERE supplier=? AND branch=?",key,""+store.branch())));
      button(p,store.number("SELECT count(*) FROM purchase_drafts WHERE branch=? AND supplier=?",""+store.branch(),key)>0?"Lanjutkan draf pembelian":"Faktur pembelian baru",true,()->invoiceForm(id));
      try(Cursor x=store.query("SELECT p.id,p.at,name,p.qty,p.cost,p.returned,p.ref,p.operator,p.batch FROM purchases p JOIN products ON product=products.id WHERE supplier=? AND p.branch=(SELECT id FROM branches WHERE active=1) ORDER BY p.batch DESC,p.id",key)){
        long previous=-1;LinearLayout c=null;
        while(x.moveToNext()){
          long purchase=x.getLong(0),units=x.getLong(3),back=x.getLong(5),batch=x.getLong(8);
          if(batch!=previous){
            c=card();previous=batch;
            long net=store.number("SELECT sum((qty-returned)*cost) FROM purchases WHERE batch=?",""+batch);
            long due=store.number("SELECT coalesce(sum(due),0) FROM debts d JOIN purchases p ON d.id=p.id WHERE batch=?",""+batch);
            txt(c,"Faktur #"+batch+" · "+x.getString(6),18,INK);
            hint(c,time(x.getLong(1))+" · "+x.getString(7));
            txt(c,rp(net)+(due>0?" · Utang "+rp(due):" · Lunas"),17,due>0?RED:GREEN);
            if(due>0&&store.manager())button(c,"Bayar utang faktur",true,()->amount("Pembayaran supplier",n->{store.payInvoice(batch,n);contact(id,true);}));
          }
          txt(c,x.getString(2)+" · "+rp((units-back)*x.getLong(4)),16,INK);
          hint(c,units+" × "+rp(x.getLong(4))+" · Retur "+back);
          try(Cursor t=store.query("SELECT due,deadline FROM debts WHERE id=?",""+purchase)){
            if(t.moveToFirst()){
              long due=t.getLong(0);hint(c,"Utang "+rp(due)+" · "+t.getString(1));
              try(Cursor y=store.query("SELECT at,amount,operator FROM payouts WHERE purchase=?",""+purchase)){
                while(y.moveToNext())hint(c,time(y.getLong(0))+" · "+rp(y.getLong(1))+" · "+y.getString(2));
              }
              if(due>0&&store.manager())button(c,"Bayar utang",true,()->amount("Pembayaran supplier",n->{store.settle(purchase,n);contact(id,true);}));
            }
          }
          if(back<units)button(c,"Retur barang",false,()->amount("Retur unit",n->{store.giveBack(purchase,n);contact(id,true);}));
        }
      }
    }else{
      boolean member=store.number("SELECT member FROM parties WHERE id=?",key)==1;
      txt(body,member?"Member aktif":"Pelanggan umum",18,member?GREEN:INK);
      if(store.manager()&&!store.satellite())button(body,member?"Nonaktifkan member":"Aktifkan member",false,()->{store.membership(id,!member);contact(id,false);});
      try(Cursor x=store.query("SELECT s.id,s.at,s.total,s.method,s.void_at,b.due FROM sales s JOIN detail d ON d.sale=s.id LEFT JOIN balances b ON b.id=s.id WHERE d.customer=? ORDER BY s.id DESC",key)){
        while(x.moveToNext()){
          long sale=x.getLong(0),due=x.getLong(5);LinearLayout c=card();
          txt(c,invoice(sale)+" · "+rp(x.getLong(2)),17,INK);
          hint(c,time(x.getLong(1))+" · "+(x.isNull(4)?x.getString(3):"Batal"));
          try(Cursor y=store.query("SELECT at,amount,operator FROM collections WHERE sale=? ORDER BY id",""+sale)){
            while(y.moveToNext())hint(c,time(y.getLong(0))+" · "+rp(y.getLong(1))+" · "+y.getString(2));
          }
          if(due>0)button(c,"Bayar piutang · "+rp(due),true,()->amount("Terima tunai",n->{store.collect(sale,n);contact(id,false);}));
        }
      }
    }
    button(foot,"Kembali",false,()->contacts(supplier));
  }
  void amount(String title,java.util.function.LongConsumer save){
    EditText e=new EditText(this);e.setInputType(InputType.TYPE_CLASS_NUMBER);
    new AlertDialog.Builder(this).setTitle(title).setView(e).setNegativeButton("Batal",null)
      .setPositiveButton("Simpan",(d,i)->safe(()->save.accept(num(e,999999999999999L)))).show();
  }
  void sites(){
    page("Cabang & gudang",false);
    LinearLayout p=card();txt(p,"Aktif · "+store.location(),19,INK);
    hint(p,"Setiap cabang punya satu gudang. Harga dan katalog dipakai bersama di HP ini.");
    if(store.owner()){
      EditText name=field(p,"Nama cabang baru","",0);
      button(p,"Tambah cabang",true,()->{store.addBranch(val(name));sites();});
    }
    try(Cursor x=store.query("SELECT id,name FROM branches WHERE active=0 ORDER BY name")){
      while(x.moveToNext()){
        long dst=x.getLong(0);String dest=x.getString(1);LinearLayout c=card();
        txt(c,dest,18,INK);
        if(store.manager())button(c,"Pindah ke "+dest,false,()->{store.switchBranch(dst);sites();});
        button(c,"Kirim stok ke "+dest,false,()->{
          page("Transfer ke "+dest,false);LinearLayout pane=card();
          EditText sku=field(pane,"SKU atau barcode","",0),units=field(pane,"Unit dikirim","",1);
          TextView info=hint(pane,"");
          watch(sku,()->info.setText(store.text("SELECT coalesce(max(name||' · tersedia '||stock),'Cari barang') FROM products WHERE sku=?",val(sku))));
          button(pane,"Simpan transfer",true,()->{store.transfer(dst,val(sku),num(units,1000000));sites();});
          button(foot,"Kembali",false,this::sites);
        });
      }
    }
    try(Cursor x=store.query("SELECT t.at,a.name,b.name,p.name,units,t.operator FROM transfers t JOIN branches a ON a.id=t.src JOIN branches b ON b.id=t.dst JOIN products p ON p.id=t.product ORDER BY t.id DESC LIMIT 50")){
      while(x.moveToNext())hint(body,time(x.getLong(0))+" · "+x.getString(5)+"\n"+x.getString(1)+" → "+x.getString(2)+" · "+x.getString(3)+" × "+x.getLong(4));
    }
    button(foot,"Kembali",false,this::settings);
  }
  void batch(boolean labels){
    page(labels?"Label barcode A4":"Stok opname",false);
    long branch=store.branch();LinearLayout c=card();
    hint(c,labels?"Label 5 kolom × 12 baris. Pilih beberapa barang dan jumlah cetaknya.":"Isi stok fisik akhir. Angka 0 mengosongkan stok. Barang lain tetap.");
    EditText note=labels?null:field(c,"Keterangan opname","",0);
    EditText sku=field(c,"SKU atau barcode","",0),qty=field(c,labels?"Jumlah label":"Stok fisik",labels?"1":"",1);
    TextView info=hint(c,"");watch(sku,()->info.setText(store.text("SELECT coalesce(max(name||' · stok '||stock),'Cari barang') FROM products WHERE sku=?",val(sku))));
    Map<Long,Long> rows=new LinkedHashMap<>(),before=new HashMap<>();
    LinearLayout list=box(body,false);
    Runnable refresh=()->{
      list.removeAllViews();
      for(long id:rows.keySet()){
        String item=store.text("SELECT name||' · '||sku FROM products WHERE id=?",""+id);
        Button line=button(list,item+(labels?"":" · "+before.get(id))+" → "+rows.get(id)+(labels?"":" · Selisih "+(rows.get(id)-before.get(id)))+"   ×",false,()->{rows.remove(id);});
        line.setOnClickListener(v->{rows.remove(id);list.removeView(v);});
      }
    };
    Runnable save=()->{
      long item=store.number("SELECT coalesce(max(id),0) FROM products WHERE sku=?",val(sku));
      require(item>0&&!val(qty).isEmpty(),"Periksa barcode dan jumlah.");
      long n=num(qty,labels?1200:1000000);require(!labels||n>0,"Minimal satu label.");
      if(!labels)before.put(item,store.number("SELECT stock FROM products WHERE id=?",""+item));
      rows.put(item,n);refresh.run();sku.setText("");qty.setText(labels?"1":"");sku.requestFocus();
    };
    enter(sku,()->focus(qty));enter(qty,save);button(c,"Tambahkan ke daftar",false,save);
    button(foot,labels?"Cetak / PDF":"Terapkan opname",true,()->{
      require(!rows.isEmpty(),"Daftar masih kosong.");
      if(labels){Labels.print(this,rows);return;}
      new AlertDialog.Builder(this).setTitle("Sesuaikan stok "+rows.size()+" barang di "+store.location()+"?").setNegativeButton("Batal",null)
        .setPositiveButton("Simpan",(d,i)->safe(()->{store.countStock(branch,rows,val(note),before);catalog(false);})).show();
    });
    button(foot,"Kembali",false,this::settings);
  }
  void returns(long sale){
    page("Retur "+invoice(sale),false);
    try(Cursor x=store.query("SELECT i.id,name,qty-coalesce((SELECT sum(qty) FROM credits WHERE item=i.id),0) FROM items i WHERE sale=?",""+sale)){
      while(x.moveToNext()){
        long item=x.getLong(0),left=x.getLong(2);LinearLayout c=card();
        txt(c,x.getString(1)+" · sisa "+left,17,INK);if(left<=0)continue;
        EditText qty=field(c,"Unit kembali","",1),reason=field(c,"Alasan retur","",0);
        button(c,"Periksa nilai retur",true,()->{
          long units=num(qty,left);long[] q=store.quote(item,units);
          new AlertDialog.Builder(this).setTitle("Kembalikan "+units+" unit ke stok?")
            .setMessage("Kurangi piutang "+rp(q[0]-q[2])+"\nKembalikan uang secara manual "+rp(q[2]))
            .setNegativeButton("Batal",null).setPositiveButton("Catat retur",(d,k)->safe(()->{store.returnSale(item,units,val(reason));receipt(sale);})).show();
        });
      }
    }
    button(foot,"Kembali",false,()->receipt(sale));
  }
  final BroadcastReceiver refreshWifi=new BroadcastReceiver(){
    public void onReceive(Context context,Intent intent){
      if(!logged||busy||backupOnly)return;
      if(screen.equals("Sinkronisasi Wi-Fi")&&store.owner()&&AutoSync.prefs(Kasir.this).getBoolean("enabled",false))safe(Kasir.this::network);
      if(syncStatus!=null&&syncStatus.dialog!=null){syncStatus.update();return;}
      if(screen.equals("Kasir")&&store.number("SELECT count(*) FROM cart")==0){
        EditText query=shell.findViewWithTag("Cari atau pindai barcode");
        if(query==null||val(query).isEmpty())safe(Kasir.this::pos);
      }
    }
  };
  public void onStart(){
    super.onStart();
    IntentFilter f=new IntentFilter("id.bizni.kasir.REFRESH");
    if(Build.VERSION.SDK_INT>=33)registerReceiver(refreshWifi,f,Context.RECEIVER_NOT_EXPORTED);
    else registerReceiver(refreshWifi,f);
  }
  volatile Lan session;
  void askAlerts(){
    SharedPreferences config=AutoSync.prefs(this);
    if(Build.VERSION.SDK_INT>=33&&store.owner()&&!store.satellite()&&config.getBoolean("enabled",false)
       &&!config.getBoolean("alertAsked",false)&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=0){
      config.edit().putBoolean("alertAsked",true).apply();
      requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},83);
    }
  }
  void network(){
    store.permit(store.owner());
    page("Sinkronisasi Wi-Fi",false);
    boolean replica=store.satellite();
    LinearLayout c=card();txt(c,replica?"HP tambahan":"HP utama",20,INK);
    button(c,"Nama HP · "+SyncStatus.name(AutoSync.prefs(this)),false,()->{
      EditText input=new EditText(this);input.setSingleLine();input.setText(SyncStatus.name(AutoSync.prefs(this)));input.selectAll();
      new AlertDialog.Builder(this).setTitle("Nama HP di kasir").setView(input).setNegativeButton("Batal",null)
        .setPositiveButton("Simpan",(d,k)->safe(()->{
          String label=SyncStatus.clean(val(input));require(!label.isEmpty(),"Isi nama HP.");
          AutoSync.prefs(this).edit().putString("label",label).apply();network();
        })).show();
    });
    long at=store.number("SELECT synced FROM network");
    hint(c,at==0?"Belum tersambung":"Terakhir · "+time(at));
    if(replica)txt(c,store.pending()+" nota menunggu pengiriman",18,RED);
    SharedPreferences config=AutoSync.prefs(this);
    boolean enabled=config.getBoolean("enabled",false);
    if(enabled){
      txt(c,AutoSync.running?"Otomatis aktif":"Memulai layanan",18,AutoSync.running?GREEN:MUTED);
      hint(c,config.getString("status","Menunggu Wi-Fi"));
      hint(c,"Setelah HP dinyalakan ulang, buka kunci layar sekali. Bizni melanjutkan sinkronisasi tanpa membuka kasir.");
      if(!replica){
        int delay=config.getInt("delayMinutes",5);
        hint(c,"Peringatan otomatis setelah 90 detik tanpa kabar. Jumlah transaksi mengikuti laporan terakhir tiap kasir.");
        button(c,"Batas antrean · "+delay+" menit",false,()->{
          int[] choices={2,5,10,15};
          new AlertDialog.Builder(this).setTitle("Peringatkan jika antrean mencapai")
            .setItems(new String[]{"2 menit","5 menit","10 menit","15 menit"},(d,i)->{
              config.edit().putInt("delayMinutes",choices[i]).apply();network();
            }).show();
        });
        NotificationManager nm=getSystemService(NotificationManager.class);
        NotificationChannel ch=nm.getNotificationChannel(SyncAlerts.CHANNEL);
        if(!nm.areNotificationsEnabled()||(ch!=null&&ch.getImportance()==NotificationManager.IMPORTANCE_NONE)){
          txt(c,"Notifikasi peringatan diblokir oleh Android.",15,RED);
          button(c,"Buka pengaturan notifikasi",false,()->startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getPackageName())));
        }
      }
      if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=0)
        button(c,"Tampilkan notifikasi sinkronisasi",false,()->requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},83));
      if(Build.VERSION.SDK_INT>=28&&getSystemService(ActivityManager.class).isBackgroundRestricted()){
        txt(c,"Android membatasi aktivitas latar belakang. Periksa izin baterai Bizni.",15,RED);
        button(c,"Pengaturan aplikasi",false,()->startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName()))));
      }
      hint(c,"Saat keranjang kosong, nota dikirim otomatis dan perubahan diperiksa sekitar 30 detik sekali.");
      button(c,"Hentikan dan lupakan pasangan",false,()->new AlertDialog.Builder(this).setTitle("Putuskan semua pasangan?")
        .setMessage("Data dan antrean tetap tersimpan. Untuk menyambung lagi diperlukan kode baru.")
        .setPositiveButton("Putuskan",(d,k)->{AutoSync.disable(this);network();}).setNegativeButton("Batal",null).show());
      if(replica){button(foot,"Kembali",false,this::settings);return;}
    }
    hint(c,"Pasangkan satu kali untuk sinkronisasi otomatis. Kedua HP harus menggunakan versi 0.6.0 atau lebih baru.");
    hint(c,"Gunakan Wi-Fi lokal yang sama tanpa isolasi antarperangkat. Selesaikan keranjang di kedua HP. Tetap di layar ini sampai selesai.");
    if(!replica){
      hint(c,"Berikan kode hanya kepada pemilik HP tepercaya. Semua data operasional termasuk laporan dan pelanggan akan disalin. Akun dan PIN tetap lokal.");
      button(c,"Pasangkan HP tambahan",true,()->{
        Lan.ready(store);
        try{connect(true,Lan.local(null).getHostAddress(),Lan.code());}
        catch(Exception e){error("Wi-Fi lokal tidak terdeteksi. Periksa sambungan.");}
      });
    }
    if(replica||store.empty()){
      LinearLayout join=card();txt(join,replica?"Kirim dan perbarui":"Jadikan HP tambahan",18,INK);
      hint(join,replica?"Kirim nota baru lalu ambil data terbaru dari HP utama.":"Ambil data dari HP utama. HP ini tetap bisa menjual tanpa jaringan. Pengaturan barang, retur dan cicilan dikelola di HP utama.");
      EditText ip=field(join,"Alamat IP utama",prefs().getString("ip",""),0),key=field(join,"Kode sekali pakai","",0);
      button(join,"Pasangkan otomatis",true,()->{
        String code=val(key).toUpperCase(Locale.ROOT).replace("-","").replace(" ","");
        require(code.matches("[A-HJ-NP-Z2-9]{16}"),"Periksa 16 karakter kode.");
        connect(false,val(ip),code);
      });
    }else hint(body,"Untuk menambahkan HP, buat toko kosong di HP tersebut lalu buka menu ini. Dua toko mandiri yang sudah berisi data tidak digabung otomatis.");
    button(foot,"Kembali",false,this::settings);
  }
  void connect(boolean host,String ip,String code){
    Lan.ready(store);
    page(host?"Menunggu HP tambahan":"Menghubungkan",false);
    LinearLayout c=card();txt(c,ip,22,INK);
    if(host){
      hint(c,"Masukkan IP dan kode ini di HP tambahan dalam 90 detik.");
      txt(c,code.substring(0,4)+"-"+code.substring(4,8)+"-"+code.substring(8,12)+"-"+code.substring(12),19,RED);
    }
    hint(c,"Jangan tutup aplikasi. Jika terputus, ulangi dengan kode baru.");
    Lan lan=new Lan();lan.pairing=AutoSync.prefs(this);session=lan;
    Button cancel=button(foot,"Kembali",false,this::network);
    cancel.setOnClickListener(v->{if(busy){lan.stop();cancel.setText("Kembali");}else safe(this::network);});
    background(()->{
      try{lan.run(store,host,ip,code);}
      finally{session=null;}
      return null;
    },()->{
      if(!host){
        prefs().edit().putString("ip",ip).apply();
        AutoSync.prefs(this).edit().putString("ip",ip).apply();
      }
      AutoSync.start(this);askAlerts();
      network();
      long negative=store.number("SELECT count(*) FROM products WHERE stock<0")+store.number("SELECT count(*) FROM bins WHERE units<0");
      alert.setTextColor(negative>0?RED:GREEN);
      error("Sinkronisasi selesai."+(negative>0?" Periksa "+negative+" stok minus di seluruh cabang.":""));
    });
    cancel.setText("Hentikan / kembali");
  }
  void settings(){
    if(backupOnly||!logged){auth();return;}
    page("Toko",true);LinearLayout c=card();
    txt(c,store.text("SELECT store FROM owner"),20,INK);hint(c,store.role+" · "+store.user);
    button(c,"Keluar dan kunci",false,this::auth);
    LinearLayout tools=card();txt(tools,"Operasional",19,INK);
    if(store.cashier()&&!store.satellite())button(tools,"Pelanggan & piutang",false,()->contacts(false));
    if(store.inventory()){
      button(tools,"Cabang & gudang",false,this::sites);
      button(tools,"Stok opname",false,()->batch(false));
      button(tools,"Label barcode",false,()->batch(true));
    }
    if(store.inventory())button(tools,"Pembelian supplier",false,()->contacts(true));
    if(store.cashier())button(tools,"Printer Bluetooth",false,this::bluetooth);
    if(!store.owner())return;
    button(tools,"Lisensi Bizni · Aktif",false,()->License.show(this));
    button(tools,store.satellite()?"Sinkronisasi Wi-Fi · "+store.pending()+" nota":"Sinkronisasi Wi-Fi",true,this::network);
    if(!store.satellite())button(tools,"Riwayat sinkronisasi",false,()->new SyncHistory(this).list());
    button(tools,"Karyawan",false,this::team);
    button(tools,"Ubah PIN pemilik",false,()->pinForm(store.user,true));
    if(!store.satellite()){
    button(tools,"Impor / ekspor Excel",false,this::sheets);
    CheckBox allow=add(c,new CheckBox(this),6);allow.setText("Izinkan penjualan stok minus");allow.setChecked(store.number("SELECT negative FROM owner")==1);
    allow.setOnCheckedChangeListener((v,checked)->safe(()->store.sql("UPDATE owner SET negative=?",checked?1:0)));

    }
    LinearLayout data=card();txt(data,"Data lokal",19,INK);hint(data,"Simpan backup sebelum mengganti HP atau menghapus aplikasi. Data tidak disinkronkan dengan komputer.");
    SharedPreferences schedule=DailyBackup.prefs(this);
    if(schedule.contains("failed"))txt(data,"Backup harian gagal. Periksa folder.",16,RED);
    button(data,"Backup harian",true,this::daily);
    button(data,"Buat backup",false,()->backup(true));if(!store.satellite())button(data,"Pulihkan backup",false,()->backup(false));
    hint(body,"Bizni Kasir 1.0.0 · SQLite · Tanpa internet");
  }
  void mapping(List<String[]> raw){
    page("Kolom barang",false);
    LinearLayout c=card();hint(c,"Periksa "+(raw.size()-1)+" baris untuk cabang "+store.location()+". Pilih kolom stok sesuai gudang asal.");
    List<String> names=new ArrayList<>();List<Integer> cols=new ArrayList<>();
    names.add("Tidak dipakai");cols.add(-1);
    String[] header=raw.get(0);int[] idx=Sheets.defaults(header);
    for(int i=0;i<header.length;i++)if(!header[i].trim().isEmpty()){
      names.add(header[i]+" · "+raw.get(1)[i]);cols.add(i);
    }
    Spinner[] select=new Spinner[5];
    for(int i=0;i<5;i++){hint(c,Sheets.HEADER[i]);select[i]=choose(c,names);select[i].setSelection(cols.indexOf(idx[i]));}
    button(foot,"Periksa impor",true,()->{
      for(int i=0;i<5;i++)idx[i]=cols.get(select[i].getSelectedItemPosition());
      List<String[]> rows=Sheets.map(raw,idx);String[] first=rows.get(0);
      new AlertDialog.Builder(this).setTitle("Tambahkan "+rows.size()+" barang?").setMessage("Contoh · "+first[1]+" · "+first[0]+"\nHarga Rp"+first[2]+" · Modal Rp"+first[3]+" · Stok "+first[4]+"\nSKU ganda membatalkan seluruh impor.")
        .setNegativeButton("Batal",null).setPositiveButton("Impor",(d,k)->safe(()->background(()->{Sheets.insert(store,rows);return null;},()->catalog(false)))).show();
    });
    button(foot,"Batal",false,this::sheets);
  }
  void sheets(){
    store.permit(store.owner());page("Excel · Barang",false);LinearLayout p=card();
    hint(p,"Ekspor untuk mendapatkan contoh .xlsx. Impor hanya barang baru. Mendukung ekspor SID Retail berformat Excel modern termasuk ekstensi .xls. Petakan kolom sebelum menyimpan. Format SKU sebagai teks dan angka sebagai bilangan bulat. Maksimal 10.000 barang.");
    button(p,"Ekspor barang",true,()->background(()->{pendingFile=Sheets.export(store);return null;},()->
      startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").putExtra(Intent.EXTRA_TITLE,"Barang.xlsx"),73)));
    button(p,"Impor barang baru",false,()->startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),74));
    button(foot,"Kembali",false,this::settings);
  }
  int dailyHour=21;
  void daily(){
    store.permit(store.owner());page("Backup harian",false);
    SharedPreferences p=DailyBackup.prefs(this);
    LinearLayout c=card();boolean enabled=p.contains("folder");
    txt(c,enabled?"Backup otomatis aktif":"Belum diaktifkan",19,enabled?GREEN:INK);
    if(enabled){
      hint(c,"Folder · "+android.provider.DocumentsContract.getTreeDocumentId(Uri.parse(p.getString("folder",""))));
      hint(c,"Terakhir berhasil · "+time(p.getLong("last",0))+"\n"+p.getString("file",""));
      if(p.contains("failed"))txt(c,"Gagal pada "+time(p.getLong("failed",0))+". Periksa ruang kosong dan pilih ulang folder.",15,RED);
      button(c,"Backup sekarang",true,()->background(()->{DailyBackup.runBackup(this,true);return null;},this::daily));
      button(c,"Nonaktifkan jadwal",false,()->background(()->{DailyBackup.stopDaily(this);return null;},this::daily));
    }
    LinearLayout setup=card();
    hint(setup,"Pilih jam setelah toko tutup. Android bisa menunda saat HP hemat daya. File lama tetap disimpan. Periksa ruang kosong secara rutin.");
    ArrayList<String> hours=new ArrayList<>();for(int i=0;i<24;i++)hours.add(String.format(Locale.ROOT,"%02d.00",i));
    Spinner hour=choose(setup,hours);hour.setSelection(p.getInt("hour",21));
    EditText pass=field(setup,"Kata sandi backup","",3),again=field(setup,"Ulangi kata sandi","",3);
    hint(setup,"Gunakan minimal 8 karakter dan simpan kata sandi di tempat lain. Pilih subfolder lokal, misalnya Dokumen/Bizni. Backup pertama dibuat langsung.");
    button(setup,enabled?"Ganti folder atau jadwal":"Pilih folder dan aktifkan",true,()->{
      String key=pass.getText().toString();
      require(key.length()>=8&&key.equals(again.getText().toString()),"Periksa panjang dan konfirmasi kata sandi.");
      dailyHour=hour.getSelectedItemPosition();password=key;
      startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        |Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_PREFIX_URI_PERMISSION),75);
    });
    button(c,"Uji pemulihan file",false,this::verifyBackup);
    button(c,"Periksa database",false,()->background(()->{store.integrity();return null;},()->new AlertDialog.Builder(this)
      .setTitle("Pemeriksaan selesai").setMessage("Struktur dan relasi database valid.").setPositiveButton("Tutup",null).show()));
    button(foot,"Kembali",false,this::settings);
  }
  void verifyBackup(){
    page("Uji pemulihan",false);LinearLayout c=card();
    hint(c,"File akan dipulihkan ke database sementara tanpa mengubah toko aktif.");
    EditText pass=field(c,"Kata sandi backup","",3);
    button(c,"Pilih file .bzk",true,()->{
      require(pass.length()>=8,"Minimal 8 karakter.");password=pass.getText().toString();
      startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),76);
    });
    button(foot,"Kembali",false,this::daily);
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
    if(!store.owner()||(backupOnly&&code!=71))return;
    if(code==74){
      List<String[]> rows=new ArrayList<>();
      background(()->{try(InputStream in=getContentResolver().openInputStream(data.getData())){rows.addAll(Sheets.read(in));}return null;},()->mapping(rows));
      return;
    }
    final Uri uri=data.getData();final byte[] bytes=pendingFile;final String key=password;
    pendingFile=null;password="";
    if(code==75&&!key.isEmpty()){
      background(()->{DailyBackup.configure(this,uri,dailyHour,key);return null;},this::daily);return;
    }
    if(code==76&&!key.isEmpty()){
      String[] summary={""};
      background(()->{
        try(Store test=new Store(this,null)){
          test.setup("Uji","lokal","000000");
          test.restore(DailyBackup.read(this,uri),key);
          summary[0]=test.text("SELECT store FROM owner")+"\n"+test.number("SELECT count(*) FROM products")+" barang · "+
            test.number("SELECT count(*) FROM sales")+" nota\n"+test.number("SELECT count(*) FROM timeline")+" peristiwa sinkronisasi";
        }
        return null;
      },()->new AlertDialog.Builder(this).setTitle("Uji pemulihan berhasil").setMessage(summary[0]).setPositiveButton("Tutup",null).show());return;
    }
    background(()->{
      if(code==71&&bytes!=null)DailyBackup.write(this,uri,bytes);
      else if(code==73&&bytes!=null){
        try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")){out.write(bytes);}
      }else if(code==72&&!key.isEmpty()){
        store.restore(DailyBackup.read(this,uri),key);
      }else throw new IOException();
      return null;
    },()->{settings();Toast.makeText(this,code==73?"Excel tersimpan":code==71?"Backup tersimpan":"Data dipulihkan",Toast.LENGTH_LONG).show();});
  }
}
