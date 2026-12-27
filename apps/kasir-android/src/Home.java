package id.bizni.kasir;

import android.database.Cursor;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.*;
import java.text.SimpleDateFormat;
import java.util.*;
import static id.bizni.kasir.Kasir.*;

final class Home {
  static final int NAVY=0xff192946, LIGHT=0xffdae3f4;
  static class Trend extends View {
    final long[] values;
    final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    Trend(Kasir k,long[] values,String description){super(k);this.values=values;setContentDescription(description);}
    protected void onDraw(Canvas canvas){
      int w=getWidth(),h=getHeight();float unit=getResources().getDisplayMetrics().density;
      long max=0,min=0;for(long v:values){max=Math.max(max,v);min=Math.min(min,v);}
      float step=(w-24*unit)/6,base=h-8*unit,scale=(h-18*unit)/Math.max(1f,(float)max-min);
      Path area=new Path(),line=new Path();float y=0,x=0,zero=base+min*scale;
      paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(unit);paint.setColor(0x40ffffff);
      canvas.drawLine(0,zero,w,zero,paint);
      if(max==0&&min==0)return;
      area.moveTo(12*unit,zero);
      for(int i=0;i<7;i++){
        x=12*unit+i*step;y=base-(values[i]-min)*scale;
        area.lineTo(x,y);if(i==0)line.moveTo(x,y);else line.lineTo(x,y);
      }
      area.lineTo(x,zero);area.close();paint.setStyle(Paint.Style.FILL);
      paint.setShader(new LinearGradient(0,0,0,h,0x99ff7883,0x00ff7883,Shader.TileMode.CLAMP));canvas.drawPath(area,paint);
      paint.setShader(null);paint.setStyle(Paint.Style.STROKE);paint.setStrokeJoin(Paint.Join.ROUND);paint.setColor(0xffff8892);
      paint.setStrokeWidth(2.5f*unit);canvas.drawPath(line,paint);paint.setStyle(Paint.Style.FILL);
      for(int i=0;i<7;i++){
        paint.setColor(i==6?WHITE:0xffffa2ab);canvas.drawCircle(12*unit+i*step,base-(values[i]-min)*scale,(i==6?4:2.5f)*unit,paint);
      }
    }
  }
  static void metric(Kasir k,LinearLayout row,String label,String value,int color){
    LinearLayout tile=k.box(row,false);tile.setBackground(k.shape(Ui.SOFT,13));tile.setPadding(k.dp(11),k.dp(10),k.dp(8),k.dp(4));
    k.txt(tile,label,13,MUTED);k.txt(tile,value,18,color);
  }
  static void show(Kasir k){
    Store s=k.store;s.permit(s.owner());k.page("Beranda",true);
    Calendar day=Profit.day();String site=""+s.branch();
    String date=new SimpleDateFormat("EEEE, d MMMM yyyy",k.locale).format(day.getTime());
    long[] dates=new long[8],sales=new long[7];day.add(Calendar.DATE,-6);
    String[] days=new String[7];StringBuilder description=new StringBuilder("Penjualan tujuh hari setelah retur");
    for(int i=0;i<8;i++){
      dates[i]=day.getTimeInMillis();
      if(i<7)days[i]=new SimpleDateFormat("EEE",k.locale).format(day.getTime());
      day.add(Calendar.DATE,1);
    }
    Profit today;long receipts,low,units;
    s.db().beginTransactionNonExclusive();
    try{
      for(int i=0;i<7;i++){
        String a=""+dates[i],b=""+dates[i+1];
        sales[i]=s.number("SELECT coalesce(sum(total),0) FROM sales WHERE void_at IS NULL AND branch=? AND at>=? AND at<?",site,a,b)
          -s.number("SELECT coalesce(sum(c.amount),0) FROM credits c JOIN items i ON c.item=i.id JOIN sales s ON s.id=i.sale WHERE s.branch=? AND c.at>=? AND c.at<?",site,a,b);
        description.append(", ").append(days[i]).append(" ").append(k.rp(sales[i]));
      }
      today=new Profit(s,dates[6],dates[7]);
      receipts=s.number("SELECT count(*) FROM sales WHERE void_at IS NULL AND branch=? AND at>=? AND at<?",site,""+dates[6],""+dates[7]);
      units=s.number("SELECT coalesce(sum(qty),0) FROM items JOIN sales ON sale=sales.id WHERE void_at IS NULL AND branch=? AND at>=? AND at<?",site,""+dates[6],""+dates[7]);
      low=s.number("SELECT count(*) FROM products WHERE stock<=reorder");
      s.db().setTransactionSuccessful();
    }finally{s.db().endTransaction();}
    LinearLayout main=k.body,right=k.wide()?k.second(1f):main;
    LinearLayout hero=k.card();
    GradientDrawable bg=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{NAVY,0xff253b61});bg.setCornerRadius(k.dp(21));hero.setBackground(bg);
    hero.setPadding(k.dp(18),k.dp(16),k.dp(18),k.dp(10));
    k.txt(hero,date,14,LIGHT);
    k.txt(hero,"Omzet hari ini",16,WHITE);
    TextView big=k.txt(hero,k.rp(sales[6]),31,WHITE);big.setTag("today-sales");
    k.txt(hero,"7 hari terakhir  ·  Setelah retur, termasuk pajak",13,LIGHT);
    hero.addView(new Trend(k,sales,description.toString()),-1,k.dp(k.wide()?108:76));
    LinearLayout ticks=k.box(hero,true);ticks.setGravity(Gravity.CENTER);
    for(int i=0;i<7;i++){TextView t=k.txt(ticks,days[i],12,i==6?WHITE:LIGHT);t.setGravity(Gravity.CENTER);}
    LinearLayout stats=k.card();
    LinearLayout row=k.box(stats,true);metric(k,row,"Nota",Long.toString(receipts),INK);metric(k,row,"Unit terjual",Long.toString(units),INK);
    LinearLayout profit=k.box(stats,true);profit.setPadding(0,k.dp(12),0,k.dp(3));
    k.txt(profit,"Laba usaha",15,MUTED);
    TextView value=k.txt(profit,today.missing>0?"Modal belum lengkap":k.rp(today.net),17,today.missing>0?MUTED:today.net<0?RED:GREEN);value.setGravity(Gravity.END);
    k.button(stats,"Laba rugi hari ini",false,()->Profit.show(k,Profit.day(),Profit.day()));
    k.body=right;
    LinearLayout quick=k.card();k.txt(quick,"Akses cepat",18,INK);
    Button sale=k.button(quick,"Buka kasir",true,k::pos);Ui.leading(k,sale,"cart",WHITE);
    if(s.inventory()){
      k.button(quick,"Pantau stok · "+low+" SKU",false,()->k.stockReview(0));
      k.button(quick,"Pembelian supplier",false,()->k.contacts(true));
      k.button(quick,"Pelanggan & piutang",false,()->k.contacts(false));
    }
    LinearLayout news=k.card();k.txt(news,"Nota terbaru",18,INK);
    try(Cursor x=s.query("SELECT id,total,at,method FROM sales WHERE branch=? AND void_at IS NULL ORDER BY at DESC,id DESC LIMIT 4",site)){
      if(x.getCount()==0)k.hint(news,"Belum ada penjualan di cabang ini.");
      while(x.moveToNext()){
        long id=x.getLong(0);
        Button entry=k.button(news,k.invoice(id)+"  ·  "+k.rp(x.getLong(1))+"\n"+k.time(x.getLong(2))+"  ·  "+x.getString(3),false,()->{k.returnPage="Beranda";k.receipt(id);});
        Ui.action(k,entry,"paper");
      }
    }
    k.hint(news,"Data lokal · "+new SimpleDateFormat("HH:mm",k.locale).format(new Date())+" · Periksa sinkronisasi sebelum tutup toko.");
    k.button(news,"Perbarui beranda",false,()->show(k));k.body=main;
  }
}
