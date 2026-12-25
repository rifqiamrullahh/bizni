package id.bizni.companion;

import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.view.*;
import android.widget.*;
import android.graphics.drawable.GradientDrawable;
import android.text.InputFilter;
import android.text.InputType;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import javax.net.ssl.*;

public class MainActivity extends Activity {
  final ExecutorService pool=Executors.newSingleThreadExecutor();
  final LinkedHashMap<String,Integer> cart=new LinkedHashMap<>();
  final Map<String,String> names=new HashMap<>();
  JSONObject pair;
  LinearLayout root,results,lines,connected;
  TextView status,branch;
  EditText search,label;
  Button connect,send,track;
  boolean busy;
  String previous="",id="";
  int dp(int px){return Math.round(px*getResources().getDisplayMetrics().density);}
  <T extends View> T add(LinearLayout parent,T view){
    LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);
    p.bottomMargin=dp(10);parent.addView(view,p);return view;
  }
  LinearLayout column(LinearLayout parent){
    LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);
    return add(parent,box);
  }
  TextView text(LinearLayout parent,String value,int size){
    TextView t=add(parent,new TextView(this));t.setText(value);t.setTextSize(size);t.setTextColor(0xff172033);return t;
  }
  EditText field(LinearLayout parent,String hint,int limit){
    EditText e=add(parent,new EditText(this));e.setHint(hint);e.setSingleLine(true);e.setInputType(InputType.TYPE_CLASS_TEXT);
    e.setFilters(new InputFilter[]{new InputFilter.LengthFilter(limit)});e.setMinHeight(dp(48));return e;
  }
  Button button(LinearLayout parent,String title,boolean primary,View.OnClickListener action){
    Button b=add(parent,new Button(this));b.setText(title);b.setAllCaps(false);b.setTextSize(16);b.setMinHeight(dp(48));
    b.setPadding(dp(14),dp(10),dp(14),dp(10));b.setTextColor(primary?0xffffffff:0xff172033);
    GradientDrawable bg=new GradientDrawable();bg.setColor(primary?0xffb51c28:0xffffffff);bg.setCornerRadius(dp(12));bg.setStroke(dp(1),primary?0xffb51c28:0xffdae1eb);
    b.setBackground(bg);b.setOnClickListener(v->{if(!busy)action.onClick(v);});return b;
  }
  @Override public void onCreate(Bundle state){
    super.onCreate(state);
    ScrollView scroll=new ScrollView(this);root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(0xfff4f6f9);
    scroll.setOnApplyWindowInsetsListener((v,i)->{v.setPadding(0,i.getSystemWindowInsetTop(),0,i.getSystemWindowInsetBottom());return i;});
    root.setPadding(dp(20),dp(22),dp(20),dp(16));scroll.addView(root);setContentView(scroll);
    text(root,"Bizni LAN",28).setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
    branch=text(root,"Sambungkan ke Wi-Fi toko. Pilih file koneksi dari menu Jaringan & lisensi di komputer pusat.",16);
    connect=button(root,"Pilih file koneksi",true,v->startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE),1));
    status=text(root,"",16);status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
    connected=column(root);connected.setVisibility(View.GONE);
    track=button(connected,"Cek status pesanan terakhir",false,v->{
      try{request(new JSONObject().put("action","track").put("id",getPreferences(MODE_PRIVATE).getString("lastOrder","")));}
      catch(JSONException e){status.setText("Tidak dapat memeriksa pesanan.");}
    });
    track.setVisibility(getPreferences(MODE_PRIVATE).contains("lastOrder")?View.VISIBLE:View.GONE);
    search=field(connected,"Nama, SKU atau barcode",100);
    search.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
    search.setOnEditorActionListener((v,a,e)->{lookup();return true;});
    button(connected,"Cari barang",true,v->lookup());
    text(connected,"Keranjang",20);lines=column(connected);
    label=field(connected,"Nama pesanan",50);
    send=button(connected,"Kirim ke kasir",true,v->submit());
    text(connected,"Harga dasar · ketuk barang untuk menambah",15);
    results=column(connected);
    button(connected,"Putuskan koneksi",false,v->{pair=null;cart.clear();names.clear();recreate();});
  }
  @Override public void onDestroy(){pool.shutdownNow();super.onDestroy();}
  String read(InputStream source,int limit)throws Exception{
    try(InputStream in=source;ByteArrayOutputStream out=new ByteArrayOutputStream()){
      byte[] buf=new byte[4096];int n;
      while((n=in.read(buf))!=-1){if(out.size()+n>limit)throw new IOException();out.write(buf,0,n);}
      return out.toString("UTF-8");
    }
  }
  @Override protected void onActivityResult(int code,int result,Intent data){
    super.onActivityResult(code,result,data);
    if(code!=1||result!=RESULT_OK||data==null||data.getData()==null)return;
    try{
      JSONObject p=new JSONObject(read(getContentResolver().openInputStream(data.getData()),16384));
      String host=p.getString("host");int port=p.getInt("port");
      if(!host.matches("(10|192[.]168|172[.](1[6-9]|2[0-9]|3[01]))[.][0-9.]+")||!android.util.Patterns.IP_ADDRESS.matcher(host).matches()||
        port<1024||port>65535||p.getInt("version")!=1||!p.getString("token").matches("[a-f0-9]{64}"))throw new IOException();
      pair=p;lookup();
    }catch(Exception e){status.setText("File koneksi tidak dapat dibaca.");}
  }
  JSONObject call(JSONObject p,JSONObject input)throws Exception{
    if(p.getLong("expires")<=System.currentTimeMillis())throw new IOException();
    KeyStore ks=KeyStore.getInstance(KeyStore.getDefaultType());ks.load(null,null);
    ks.setCertificateEntry("bizni",CertificateFactory.getInstance("X.509").generateCertificate(
      new ByteArrayInputStream(p.getString("cert").getBytes(StandardCharsets.US_ASCII))));
    TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());tm.init(ks);
    SSLContext ctx=SSLContext.getInstance("TLS");ctx.init(null,tm.getTrustManagers(),null);
    HttpsURLConnection c=(HttpsURLConnection)new URL("https",p.getString("host"),p.getInt("port"),"/v1").openConnection(Proxy.NO_PROXY);
    try{
      c.setSSLSocketFactory(ctx.getSocketFactory());c.setInstanceFollowRedirects(false);c.setUseCaches(false);
      c.setConnectTimeout(7000);c.setReadTimeout(10000);c.setRequestMethod("POST");c.setDoOutput(true);
      c.setRequestProperty("Content-Type","application/json");c.setRequestProperty("Authorization","Bearer "+p.getString("token"));
      try(OutputStream os=c.getOutputStream()){os.write(input.toString().getBytes(StandardCharsets.UTF_8));}
      if(c.getResponseCode()!=200)throw new IOException();
      return new JSONObject(read(c.getInputStream(),500000));
    }finally{c.disconnect();}
  }
  void request(JSONObject body){
    if(busy||pair==null)return;busy=true;label.setEnabled(false);status.setText("Menghubungi pusat…");
    final JSONObject target=pair;
    pool.execute(()->{
      JSONObject answer=null;
      try{answer=call(target,body);}catch(Exception ignored){}
      final JSONObject reply=answer;
      runOnUiThread(()->{
        if(isDestroyed())return;
        busy=false;label.setEnabled(true);
        if(reply==null){status.setText("Gagal terhubung. Periksa Wi-Fi, masa aktif file, dan keranjang di pusat sebelum mengulang.");return;}
        if("track".equals(body.optString("action"))){
          status.setText((reply.has("saved")?reply.optString("saved")+" · ":"")+reply.optString("state"));return;
        }
        if(reply.has("saved")){
          status.setText(reply.optString("saved")+" · "+reply.optString("state"));cart.clear();names.clear();previous="";label.setText("");draw();return;
        }
        JSONArray products=reply.optJSONArray("products");if(products==null){status.setText("Respons pusat tidak sesuai.");return;}
        connect.setVisibility(View.GONE);connected.setVisibility(View.VISIBLE);branch.setText("Cabang "+reply.optString("branch")+" · Pembayaran di kasir pusat");
        results.removeAllViews();status.setText(products.length()==0?"Barang tidak ditemukan.":"");
        for(int i=0;i<products.length();i++){
          JSONObject row=products.optJSONObject(i);if(row==null)continue;
          String key=row.optString("id"),name=row.optString("name");
          String title=name+" · "+row.optString("sku")+"\nRp "+String.format(new Locale("id","ID"),"%,d",row.optLong("price"))+
            (row.isNull("stock")?"":" · Stok "+row.optString("stock"));
          button(results,title,false,v->{
            if(!cart.containsKey(key)&&cart.size()>=30){status.setText("Maksimal 30 jenis barang.");return;}
            names.put(key,name);cart.put(key,cart.getOrDefault(key,0)+1);draw();status.setText("Ditambahkan · "+name);
          });
        }
        draw();
      });
    });
  }
  void draw(){
    lines.removeAllViews();send.setEnabled(!cart.isEmpty());send.setAlpha(cart.isEmpty()?0.5f:1);
    if(cart.isEmpty())text(lines,"Belum ada barang",15);
    for(String key:cart.keySet())button(lines,names.get(key)+" × "+cart.get(key)+" · Kurangi",false,v->{
      int qty=cart.get(key)-1;if(qty==0)cart.remove(key);else cart.put(key,qty);draw();
    });
  }
  void lookup(){
    try{request(new JSONObject().put("action","search").put("search",search.getText().toString()));}catch(JSONException e){status.setText("Pencarian tidak valid.");}
  }
  void submit(){
    String name=label.getText().toString().trim();
    if(name.isEmpty()){label.setError("Isi nama pesanan");return;}
    try{
      JSONArray rows=new JSONArray();
      for(String key:cart.keySet())rows.put(new JSONObject().put("variantId",key).put("quantityMilli",cart.get(key)*1000));
      JSONObject order=new JSONObject().put("label",name).put("lines",rows);
      if(!previous.equals(order.toString())){previous=order.toString();id=UUID.randomUUID().toString();}
      getPreferences(MODE_PRIVATE).edit().putString("lastOrder",id).apply();
      track.setVisibility(View.VISIBLE);
      request(new JSONObject().put("action","send").put("order",order.put("id",id)));
    }catch(JSONException e){status.setText("Pesanan tidak valid.");}
  }
}
