package id.bizni.kasir;

import java.io.*;
import java.util.*;
import java.util.zip.*;
import android.database.Cursor;
import org.xmlpull.v1.*;
import static id.bizni.kasir.Store.require;

final class Sheets {
  static final String NS="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  static final String REL="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  static final String[] HEADER={"SKU","Nama","Harga","Modal","Stok"};
  static void part(ZipOutputStream zip,String name,String xml)throws IOException{
    zip.putNextEntry(new ZipEntry(name));zip.write(xml.getBytes("UTF-8"));zip.closeEntry();
  }
  static String rel(String type,String target){
    return "<Relationships xmlns='http://schemas.openxmlformats.org/package/2006/relationships'><Relationship Id='rId1' Type='"+REL+"/"+type+"' Target='"+target+"'/></Relationships>";
  }
  static void row(StringBuilder xml,String[] values,boolean header){
    xml.append("<row>");
    for(int i=0;i<5;i++){
      String v=android.text.TextUtils.htmlEncode(values[i]);
      xml.append(header||i<2?"<c t='inlineStr'><is><t>"+v+"</t></is></c>":"<c><v>"+v+"</v></c>");
    }
    xml.append("</row>");
  }
  static byte[] export(Store db)throws Exception{
    db.permit(db.owner());ByteArrayOutputStream bytes=new ByteArrayOutputStream();
    try(ZipOutputStream z=new ZipOutputStream(bytes)){
      String type="application/vnd.openxmlformats-officedocument.spreadsheetml.";
      part(z,"[Content_Types].xml","<Types xmlns='http://schemas.openxmlformats.org/package/2006/content-types'><Default Extension='rels' ContentType='application/vnd.openxmlformats-package.relationships+xml'/><Override PartName='/xl/workbook.xml' ContentType='"+type+"sheet.main+xml'/><Override PartName='/xl/worksheets/sheet1.xml' ContentType='"+type+"worksheet+xml'/></Types>");
      part(z,"_rels/.rels",rel("officeDocument","xl/workbook.xml"));
      part(z,"xl/workbook.xml","<workbook xmlns='"+NS+"' xmlns:r='"+REL+"'><sheets><sheet name='Barang' sheetId='1' r:id='rId1'/></sheets></workbook>");
      part(z,"xl/_rels/workbook.xml.rels",rel("worksheet","worksheets/sheet1.xml"));
      StringBuilder xml=new StringBuilder("<worksheet xmlns='"+NS+"'><sheetData>");
      row(xml,HEADER,true);
      try(Cursor c=db.query("SELECT sku,name,price,cost,stock FROM products ORDER BY id")){
        require(c.getCount()<=10000,"Maksimal 10.000 barang.");
        while(c.moveToNext())row(xml,new String[]{c.getString(0),c.getString(1),c.getString(2),c.getString(3),c.getString(4)},false);
      }
      part(z,"xl/worksheets/sheet1.xml",xml.append("</sheetData></worksheet>").toString());
    }
    return bytes.toByteArray();
  }
  static XmlPullParser parser(byte[] data)throws Exception{
    XmlPullParser p=android.util.Xml.newPullParser();
    p.setFeature(XmlPullParser.FEATURE_PROCESS_DOCDECL,false);
    p.setInput(new ByteArrayInputStream(data),"UTF-8");return p;
  }
  static List<String[]> parse(InputStream in)throws Exception{
    List<String[]> raw=read(in);
    return map(raw,defaults(raw.get(0)));
  }
  static int[] defaults(String[] header){
    int[] selected={-1,-1,-1,-1,-1};
    String[][] names={{"SKU","KODE_BARCODE","BARCODE","KODE_BARANG"},{"NAMA","NAMA_BARANG"},{"HARGA","HARGA_TOKO_1","HARGA_JUAL"},{"MODAL","HPP","HARGA_BELI"},{"STOK","TOKO","STOCK"}};
    for(int i=0;i<5;i++){
      outer:for(String alias:names[i])for(int j=0;j<header.length;j++)
        if(alias.equalsIgnoreCase(header[j].trim().replace(' ','_'))){selected[i]=j;break outer;}
    }
    return selected;
  }
  static List<String[]> map(List<String[]> raw,int[] idx){
    Set<Integer> used=new HashSet<>();
    for(int j=0;j<5;j++)require(idx[j]<0?j>2:used.add(idx[j]),"Pilih kolom SKU, nama dan harga yang berbeda.");
    List<String[]> rows=new ArrayList<>();
    for(int i=1;i<raw.size();i++){
      String[] row=new String[5];
      for(int j=0;j<5;j++){
        String s=idx[j]<0?"":raw.get(i)[idx[j]].trim();
        if(j>=2){
          if(j>=3&&s.isEmpty())s="0";
          try{java.math.BigDecimal v=new java.math.BigDecimal(s);require(v.scale()>=-20&&v.scale()<=100,"Skala angka tidak valid.");s=v.setScale(0,java.math.RoundingMode.UNNECESSARY).toPlainString();}
          catch(RuntimeException e){throw new IllegalArgumentException("Angka tidak valid pada baris "+(i+1));}
        }
        row[j]=s;
      }
      rows.add(row);
    }
    return rows;
  }
  static List<String[]> read(InputStream in)throws Exception{
    byte[] sheet=null,strings=null;int left=12000000;
    try(ZipInputStream z=new ZipInputStream(in)){
      ZipEntry e;byte[] chunk=new byte[8192];
      while((e=z.getNextEntry())!=null){
        ByteArrayOutputStream b=new ByteArrayOutputStream();int n;
        while((n=z.read(chunk))!=-1){left-=n;require(left>=0,"File terlalu besar.");b.write(chunk,0,n);}
        if(e.getName().equals("xl/worksheets/sheet1.xml"))sheet=b.toByteArray();
        if(e.getName().equals("xl/sharedStrings.xml"))strings=b.toByteArray();
      }
    }
    require(sheet!=null,"Gunakan Excel modern (.xlsx atau ekspor SID berformat OOXML).");
    List<String> pool=new ArrayList<>();
    if(strings!=null){
      XmlPullParser p=parser(strings);StringBuilder item=new StringBuilder();
      for(int t=p.next();t!=1;t=p.next()){
        if(t==2&&"si".equals(p.getName()))item.setLength(0);
        if(t==2&&"t".equals(p.getName()))item.append(p.nextText());
        if(t==3&&"si".equals(p.getName()))pool.add(item.toString());
      }
    }
    List<String[]> rows=new ArrayList<>();XmlPullParser p=parser(sheet);
    String[] row=null;int col=-1;String type="";
    for(int t=p.next();t!=1;t=p.next()){
      String tag=p.getName();
      if(t==2&&"row".equals(tag)){row=new String[26];Arrays.fill(row,"");col=-1;}
      if(row==null)continue;
      if(t==2&&"c".equals(tag)){
        String ref=p.getAttributeValue(null,"r");type=p.getAttributeValue(null,"t");
        col=ref==null?col+1:ref.matches("[A-Z][0-9]+")?ref.charAt(0)-65:26;
      }
      if(t==2&&"f".equals(tag))throw new IllegalArgumentException("Ubah rumus menjadi nilai dahulu.");
      if(t==2&&col>=0&&col<26&&("v".equals(tag)||"t".equals(tag))){
        String s=p.nextText();row[col]+="s".equals(type)?pool.get(Integer.parseInt(s)):s;
        require(row[col].length()<=100,"Isi sel terlalu panjang.");
      }
      if(t==3&&"row".equals(tag)){
        if(!String.join("",row).trim().isEmpty())rows.add(row);
        require(rows.size()<=10001,"Maksimal 10.000 barang.");row=null;
      }
    }
    require(rows.size()>1,"Gunakan header SKU, Nama, Harga, Modal, Stok dan isi data.");
    return rows;
  }
  static void insert(Store db,List<String[]> rows){
    db.permit(db.owner());
    db.atomic(()->{
      int line=1;
      for(String[] r:rows){
        line++;
        try{
          long price=Long.parseLong(r[2]),cost=Long.parseLong(r[3]),stock=Long.parseLong(r[4]);
          require(price<=1000000000&&cost>=0&&cost<=1000000000&&stock>=-1000000&&stock<=1000000,"Batas angka");
          db.product(0,r[0].trim(),r[1].trim(),price,cost,stock);
        }catch(IllegalArgumentException ex){throw new IllegalArgumentException("Impor dibatalkan. Periksa SKU ganda, nama atau angka pada baris "+line+".");}
      }
    });
  }
}
