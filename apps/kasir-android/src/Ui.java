package id.bizni.kasir;

import android.graphics.*;
import android.graphics.drawable.*;
import android.content.res.ColorStateList;
import android.view.*;
import android.widget.*;
import static id.bizni.kasir.Kasir.*;

final class Ui {
  static final int SOFT=0xfff2f4f8, LINE=0xffdfe4ec, PALE=0xffffe9ed;
  static Drawable icon(Kasir k,String name,int color,int size){
    int id=k.getResources().getIdentifier("ic_"+name,"drawable",k.getPackageName());
    Drawable d=k.getDrawable(id).mutate();d.setTint(color);d.setBounds(0,0,k.dp(size),k.dp(size));return d;
  }
  static void leading(Kasir k,TextView b,String name,int color){
    b.setCompoundDrawables(icon(k,name,color,20),null,null,null);b.setCompoundDrawablePadding(k.dp(9));
  }
  static void action(Kasir k,Button b,String icon){
    b.setBackground(surface(k,WHITE,LINE,13));b.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);
    b.setPadding(k.dp(14),k.dp(12),k.dp(12),k.dp(12));b.setCompoundDrawablePadding(k.dp(12));
    b.setCompoundDrawables(icon(k,icon,RED,21),null,icon(k,"right",MUTED,17),null);
  }
  static RippleDrawable surface(Kasir k,int color,int border,int radius){
    GradientDrawable g=k.shape(color,radius);if(border!=0)g.setStroke(k.dp(1),border);
    return new RippleDrawable(ColorStateList.valueOf(0x26717d9b),g,null);
  }
  static void input(Kasir k,EditText e){
    StateListDrawable states=new StateListDrawable();
    for(boolean active:new boolean[]{true,false}){
      GradientDrawable g=k.shape(active?WHITE:0xfffafbfd,12);
      g.setStroke(k.dp(active?2:1),active?RED:0xffc5cedb);
      states.addState(active?new int[]{android.R.attr.state_focused}:new int[]{},g);
    }
    e.setBackgroundTintList(null);e.setBackground(states);e.setTextColor(INK);
  }
  static void header(Kasir k,boolean nav){
    LinearLayout h=k.box(k.shell,true);h.setPadding(k.dp(14),k.dp(4),k.dp(14),k.dp(4));h.setBackgroundColor(WHITE);
    if(!nav&&k.logged){
      ImageButton b=new ImageButton(k);b.setImageDrawable(icon(k,"back",INK,23));b.setContentDescription("Kembali");
      b.setBackground(surface(k,SOFT,0,16));b.setOnClickListener(v->k.safe(k::onBackPressed));h.addView(b,k.dp(48),k.dp(48));
    }else{
      ImageView b=new ImageView(k);b.setImageResource(k.getApplicationInfo().icon);h.addView(b,k.dp(34),k.dp(34));
    }
    TextView title=new TextView(k);title.setText(nav?k.screen:k.logged?k.screen:"Bizni");title.setTextColor(INK);
    title.setTypeface(Typeface.DEFAULT_BOLD);title.setTextSize(nav?21:19);title.setPadding(k.dp(10),0,0,0);
    title.setMaxLines(2);title.setEllipsize(android.text.TextUtils.TruncateAt.END);title.setMinHeight(k.dp(48));title.setGravity(Gravity.CENTER_VERTICAL);
    h.addView(title,new LinearLayout.LayoutParams(0,-2,1));
    if(nav){
      TextView shop=new TextView(k);shop.setText(k.store.text("SELECT store FROM owner")+"\n"+k.store.location());
      shop.setGravity(Gravity.END);shop.setTextSize(13);shop.setTextColor(MUTED);shop.setMaxLines(2);shop.setEllipsize(android.text.TextUtils.TruncateAt.END);
      h.addView(shop,new LinearLayout.LayoutParams(0,-2,1));
    }
  }
  static void navigation(Kasir k){
    LinearLayout bar=k.box(k.shell,true);bar.setBackgroundColor(WHITE);bar.setPadding(k.dp(6),k.dp(5),k.dp(6),k.dp(5));
    bar.setTag("bottom-nav");bar.setElevation(k.dp(4));
    String[] labels={"Beranda","Kasir","Barang","Laporan","Toko"},icons={"home","cart","box","bars","shop"};
    boolean[] allow={k.store.owner(),k.store.cashier(),k.store.inventory(),k.store.manager(),true};
    for(int i=0;i<labels.length;i++){
      if(!allow[i])continue;
      String tab=labels[i];boolean active=k.screen.equals(tab);int color=active?RED:MUTED;
      Button b=k.button(bar,tab,false,()->k.route(tab));
      LinearLayout.LayoutParams lp=(LinearLayout.LayoutParams)b.getLayoutParams();lp.leftMargin=lp.bottomMargin=0;
      b.setBackground(surface(k,active?PALE:WHITE,0,15));b.setTextColor(color);b.setTextSize(12);
      b.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));b.setSelected(active);
      b.setPadding(0,k.dp(7),0,k.dp(6));b.setMinHeight(k.dp(58));b.setCompoundDrawablePadding(k.dp(3));
      b.setCompoundDrawables(null,icon(k,icons[i],color,23),null,null);
    }
  }
  static void style(Kasir k,Button b,String label,boolean primary){
    String icon=null;
    if(label.startsWith("Tambah "))icon="plus";
    if(label.startsWith("Simpan "))icon="save";
    if(label.startsWith("Bayar  "))icon="wallet";
    if(label.startsWith("Pindai kamera"))icon="scan";
    if(label.startsWith("Shift ·")||label.equals("Buka shift"))icon="clock";
    if(label.startsWith("Cetak"))icon="printer";
    if(label.startsWith("Masuk")||label.startsWith("Keluar dan"))icon="lock";
    if(icon!=null&&((LinearLayout)b.getParent()).getOrientation()==LinearLayout.VERTICAL){
      leading(k,b,icon,primary?WHITE:INK);b.setPadding(k.dp(15),k.dp(11),k.dp(15),k.dp(11));
    }
    String[] menu={"Pelanggan & piutang","Cabang & gudang","Stok opname","Label barcode","Pembelian supplier","Printer Bluetooth","Sinkronisasi Wi-Fi","Riwayat sinkronisasi","Karyawan","Impor / ekspor","Backup harian","Pulihkan backup","Pantau stok","Laba rugi","Riwayat stok","Backup data","Buat backup"};
    String[] keys={"users","branch","box","tag","truck","printer","wifi","clock","users","paper","save","reload","box","bars","clock","save","save"};
    for(int i=0;i<menu.length;i++)if(label.startsWith(menu[i])){action(k,b,keys[i]);break;}
  }
}
