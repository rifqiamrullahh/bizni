package id.bizni.kasir;

import android.app.DatePickerDialog;
import android.widget.*;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import static id.bizni.kasir.Store.require;

final class Profit {
  final long sales,returns,tax,cost,expenses,missing,revenue,gross,net;
  Profit(Store s,long start,long end){
    s.permit(s.manager());
    require(start<end,"Tanggal akhir harus sama atau sesudah tanggal awal.");
    String a=""+start,b=""+end;
    String period=" AND s.branch="+s.branch()+" AND s.void_at IS NULL";
    String sold=" FROM sales s WHERE s.at>=? AND s.at<?"+period;
    String lines=" FROM items i JOIN sales s ON s.id=i.sale WHERE s.at>=? AND s.at<?"+period;
    String ret=" FROM credits c JOIN items i ON i.id=c.item JOIN sales s ON s.id=i.sale WHERE c.at>=? AND c.at<?"+period;
    sales=s.number("SELECT coalesce(sum(s.total),0)"+sold,a,b);
    returns=s.number("SELECT coalesce(sum(c.amount),0)"+ret,a,b);
    tax=s.number("SELECT coalesce(sum(s.tax),0)"+sold,a,b)-s.number("SELECT coalesce(sum(c.vat),0)"+ret,a,b);
    cost=s.number("SELECT coalesce(sum(i.qty*i.cost),0)"+lines,a,b)-s.number("SELECT coalesce(sum(c.qty*i.cost),0)"+ret,a,b);
    missing=s.number("SELECT count(*)"+lines+" AND i.cost=0",a,b)+s.number("SELECT count(*)"+ret+" AND i.cost=0",a,b);
    expenses=s.number("SELECT coalesce(sum(amount),0) FROM expenses WHERE at>=? AND at<? AND branch=?",a,b,""+s.branch());
    revenue=sales-returns-tax;gross=revenue-cost;net=gross-expenses;
  }
  static Calendar day(){
    Calendar c=Calendar.getInstance();c.set(Calendar.HOUR_OF_DAY,0);c.set(Calendar.MINUTE,0);c.set(Calendar.SECOND,0);c.set(Calendar.MILLISECOND,0);return c;
  }
  static void month(Kasir k,int offset){
    Calendar a=day();a.set(Calendar.DAY_OF_MONTH,1);a.add(Calendar.MONTH,offset);
    Calendar b=day();if(offset<0){b=(Calendar)a.clone();b.add(Calendar.MONTH,1);b.add(Calendar.DATE,-1);}
    show(k,a,b);
  }
  static void pick(Kasir k,Calendar a,Calendar b,boolean first){
    Calendar c=first?a:b;
    DatePickerDialog dialog=new DatePickerDialog(k,(v,y,m,d)->k.safe(()->{
      Calendar selected=day();selected.set(y,m,d);
      show(k,first?selected:a,first?b:selected);
    }),c.get(Calendar.YEAR),c.get(Calendar.MONTH),c.get(Calendar.DATE));
    dialog.getDatePicker().setMaxDate(System.currentTimeMillis());dialog.show();
  }
  static void show(Kasir k,Calendar a,Calendar b){
    Store s=k.store;
    Calendar end=(Calendar)b.clone();end.add(Calendar.DATE,1);
    Profit p;
    s.db().beginTransactionNonExclusive();
    try{p=new Profit(s,a.getTimeInMillis(),end.getTimeInMillis());s.db().setTransactionSuccessful();}
    finally{s.db().endTransaction();}
    k.page("Laba rugi",false);
    LinearLayout c=k.card();k.txt(c,s.location(),18,Kasir.INK);
    LinearLayout row=k.box(c,true);
    k.button(row,"Bulan lalu",false,()->month(k,-1));
    k.button(row,"Bulan ini",false,()->month(k,0));
    k.button(row,"Hari ini",false,()->show(k,day(),day()));
    SimpleDateFormat fmt=new SimpleDateFormat("dd MMM yyyy",k.locale);
    LinearLayout dates=k.box(c,true);
    k.button(dates,"Dari\n"+fmt.format(a.getTime()),false,()->pick(k,a,b,true));
    k.button(dates,"Sampai\n"+fmt.format(b.getTime()),false,()->pick(k,a,b,false));
    LinearLayout v=k.card();
    if(p.missing==0){
      k.txt(v,p.net<0?"Rugi usaha":"Laba usaha",17,Kasir.INK);
      k.txt(v,k.rp(Math.abs(p.net)),26,p.net<0?Kasir.RED:Kasir.GREEN);
      if(p.revenue>0)k.hint(v,String.format(k.locale,"Margin usaha %.2f%%",100.0*p.net/p.revenue));
    }else k.txt(v,"Laba belum tersedia · "+p.missing+" baris penjualan atau retur tanpa harga modal.",16,Kasir.RED);
    k.hint(v,"Penjualan setelah diskon  "+k.rp(p.sales)+"\nRetur penjualan  "+k.rp(p.returns)+"\nPajak bersih  "+k.rp(p.tax));
    k.txt(v,"Penjualan bersih  "+k.rp(p.revenue),17,Kasir.INK);
    if(p.missing==0){
      k.hint(v,"Harga pokok penjualan  "+k.rp(p.cost));
      k.txt(v,"Laba kotor  "+k.rp(p.gross),17,Kasir.INK);
    }
    k.hint(v,"Pengeluaran  "+k.rp(p.expenses));
    k.hint(v,"Termasuk penjualan piutang. Retur mengikuti tanggal pengembalian. Modal memakai nilai saat penjualan. Pembelian stok dan pembayaran utang tidak dihitung lagi sebagai beban.");
    k.hint(v,"Periksa antrean sinkronisasi semua HP sebelum menutup laporan.");
    k.button(k.foot,"Kembali ke laporan",false,()->k.report(0));
  }
}
