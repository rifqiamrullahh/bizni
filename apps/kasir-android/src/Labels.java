package id.bizni.kasir;

import android.graphics.*;
import android.graphics.pdf.PdfDocument;
import android.os.*;
import android.print.*;
import android.print.pdf.PrintedPdfDocument;
import com.google.zxing.oned.Code128Writer;
import java.io.*;
import java.util.*;
import static id.bizni.kasir.Store.require;

final class Labels extends PrintDocumentAdapter {
  final Kasir app;
  final List<Labels> labels=new ArrayList<>();
  String title,sku;
  boolean[] bars;
  PrintedPdfDocument pdf;
  Labels(Kasir k){app=k;}
  static void print(Kasir app,Map<Long,Long> rows){
    Labels job=new Labels(app);
    for(long id:rows.keySet()){
      Labels label=new Labels(app);String key=""+id;
      label.sku=app.store.text("SELECT sku FROM products WHERE id=?",key);
      require(label.sku.matches("[ -~]{1,24}"),"Gunakan SKU ASCII maksimal 24 karakter.");
      label.bars=new Code128Writer().encode(label.sku);
      label.title=app.store.text("SELECT name FROM products WHERE id=?",key)+" · "+app.rp(app.store.number("SELECT price FROM products WHERE id=?",key));
      require(job.labels.size()+rows.get(id)<=1200,"Maksimal 1.200 label.");
      for(int i=0;i<rows.get(id);i++)job.labels.add(label);
    }
    app.getSystemService(PrintManager.class).print("Label Bizni",job,new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
  }
  public void onLayout(PrintAttributes old,PrintAttributes attrs,CancellationSignal signal,LayoutResultCallback cb,Bundle extras){
    if(signal.isCanceled()){cb.onLayoutCancelled();return;}
    if(pdf!=null)pdf.close();pdf=new PrintedPdfDocument(app,attrs);
    cb.onLayoutFinished(new PrintDocumentInfo.Builder("Label.pdf").setPageCount((labels.size()+59)/60).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(),true);
  }
  static void draw(Canvas canvas,Paint p,String title,String sku,boolean[] bars,float w,float h){
    p.setTextAlign(Paint.Align.CENTER);p.setTextSize(8);p.setTextScaleX(1);
    p.setTextScaleX(Math.min(1,(w-6)/p.measureText(title)));canvas.drawText(title,w/2,12,p);
    p.setTextScaleX(1);p.setTextScaleX(Math.min(1,(w-6)/p.measureText(sku)));canvas.drawText(sku,w/2,h-6,p);
    float step=(w-4)/(bars.length+20);
    for(int j=0;j<bars.length;j++)if(bars[j])canvas.drawRect(2+(j+10)*step,16,2+(j+11)*step,h-16,p);
  }
  public void onWrite(PageRange[] ranges,ParcelFileDescriptor file,CancellationSignal signal,WriteResultCallback cb){
    List<PageRange> pages=new ArrayList<>();
    try(FileOutputStream out=new FileOutputStream(file.getFileDescriptor())){
      float w=pdf.getPageContentRect().width()/5f,h=pdf.getPageContentRect().height()/12f;
      Paint p=new Paint();
      for(int i=0;i*60<labels.size();i++){
        boolean want=false;for(PageRange r:ranges)if(i>=r.getStart()&&i<=r.getEnd())want=true;
        if(!want)continue;
        if(signal.isCanceled()){cb.onWriteCancelled();return;}
        PdfDocument.Page page=pdf.startPage(i);Canvas canvas=page.getCanvas();
        for(int j=0;j<60&&i*60+j<labels.size();j++){
          Labels label=labels.get(i*60+j);
          canvas.save();canvas.translate(j%5*w,j/5*h);
          draw(canvas,p,label.title,label.sku,label.bars,w,h);canvas.restore();
        }
        pdf.finishPage(page);pages.add(new PageRange(i,i));
      }
      pdf.writeTo(out);cb.onWriteFinished(pages.toArray(new PageRange[0]));
    }catch(Exception e){cb.onWriteFailed("Gagal membuat label.");}
  }
  public void onFinish(){if(pdf!=null)pdf.close();}
}
