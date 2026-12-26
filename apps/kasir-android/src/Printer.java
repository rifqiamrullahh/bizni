package id.bizni.kasir;
import android.app.Activity;
import android.os.*;
import android.print.*;
import android.print.pdf.PrintedPdfDocument;
import android.graphics.*;
import android.graphics.pdf.PdfDocument;
import java.io.*;
import java.util.*;

final class Printer extends PrintDocumentAdapter {
  final Activity owner;final String title,content;
  PrintedPdfDocument pdf;final ArrayList<String> lines=new ArrayList<>();
  int per,count;
  Printer(Activity a,String t,String s){owner=a;title=t;content=s;}
  static void print(Activity a,String t,String s){
    a.getSystemService(PrintManager.class).print(t,new Printer(a,t,s),null);
  }
  Paint paint(){Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);p.setTypeface(Typeface.MONOSPACE);p.setTextSize(10);return p;}
  public void onLayout(PrintAttributes old,PrintAttributes next,CancellationSignal signal,LayoutResultCallback cb,Bundle extra){
    if(signal.isCanceled()){cb.onLayoutCancelled();return;}
    if(pdf!=null)pdf.close();pdf=new PrintedPdfDocument(owner,next);lines.clear();
    Rect r=pdf.getPageContentRect();Paint p=paint();
    for(String line:content.split("\n")){
      while(!line.isEmpty()){
        int n=Math.max(1,p.breakText(line,true,r.width(),null));lines.add(line.substring(0,n));line=line.substring(n);
      }
    }
    per=Math.max(1,r.height()/14);count=(lines.size()+per-1)/per;
    cb.onLayoutFinished(new PrintDocumentInfo.Builder(title+".pdf").setPageCount(count).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(),true);
  }
  public void onWrite(PageRange[] ranges,ParcelFileDescriptor destination,CancellationSignal signal,WriteResultCallback cb){
    ArrayList<PageRange> printed=new ArrayList<>();
    try(FileOutputStream stream=new FileOutputStream(destination.getFileDescriptor())){
      for(int i=0;i<count;i++){
        boolean wanted=false;for(PageRange range:ranges)if(i>=range.getStart()&&i<=range.getEnd())wanted=true;
        if(!wanted)continue;
        if(signal.isCanceled()){cb.onWriteCancelled();return;}
        PdfDocument.Page page=pdf.startPage(i);Paint p=paint();
        for(int j=0;j<per&&i*per+j<lines.size();j++)page.getCanvas().drawText(lines.get(i*per+j),0,11+14*j,p);
        pdf.finishPage(page);printed.add(new PageRange(i,i));
      }
      pdf.writeTo(stream);cb.onWriteFinished(printed.toArray(new PageRange[0]));
    }catch(Exception e){cb.onWriteFailed("Gagal mencetak nota.");}
  }
  public void onFinish(){if(pdf!=null)pdf.close();}
}
