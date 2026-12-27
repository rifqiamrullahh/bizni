package id.bizni.kasir;

import android.content.*;
import android.provider.Settings;
import android.util.Base64;
import android.text.*;
import android.widget.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.X509EncodedKeySpec;
import java.util.Locale;
import static id.bizni.kasir.Store.require;

/** A perpetual grant for the Android profile, independent of shop backups and wall clock. */
final class License {
  static String hash(String text){
    try{
      byte[] bytes=MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
      StringBuilder out=new StringBuilder();
      for(byte b:bytes)out.append(String.format(Locale.ROOT,"%02X",b&255));
      return out.toString();
    }catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
  }
  static String device(Context c){
    String id=Settings.Secure.getString(c.getContentResolver(),Settings.Secure.ANDROID_ID);
    if(id==null||!id.matches("(?i)[0-9a-f]{1,16}")||id.matches("0+")||"9774d56d682e549c".equalsIgnoreCase(id))return "";
    String body=hash("bizni-android-v1/"+id.toLowerCase(Locale.ROOT)).substring(0,20);
    return body+hash("BZ1."+body).substring(0,4);
  }
  static String display(String id){return id.replaceAll("(.{4})(?!$)","$1-");}
  static String clean(String s){return s.replaceAll("\\s+","");}
  static boolean valid(String token,String id,String publicKey){
    if(id.isEmpty()||token.length()>180)return false;
    String[] p=token.split("\\.",-1);
    if(p.length!=4||!"BZ1".equals(p[0])||!id.equals(p[1])||!p[2].matches("[A-F0-9]{12}")||!p[3].matches("[a-zA-Z0-9_-]{90,96}"))return false;
    try{
      Signature verifier=Signature.getInstance("SHA256withECDSA");
      verifier.initVerify(KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(Base64.decode(publicKey,Base64.DEFAULT))));
      verifier.update(("BZ1."+id+"."+p[2]).getBytes(StandardCharsets.US_ASCII));
      int flags=Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING;
      byte[] sig=Base64.decode(p[3],flags);
      return p[3].equals(Base64.encodeToString(sig,flags))&&verifier.verify(sig);
    }catch(GeneralSecurityException|IllegalArgumentException e){return false;}
  }
  static SharedPreferences prefs(Context c){return c.getSharedPreferences("license_v1",Context.MODE_PRIVATE);}
  static String saved(Context c){return prefs(c).getString("grant","");}
  static boolean active(Context c){return valid(saved(c),device(c),IssuerKey.PUBLIC);}
  static void activate(Context c,String input){
    String grant=clean(input),id=device(c);
    require(!id.isEmpty(),"Kode perangkat tidak tersedia.");
    require(valid(grant,id,IssuerKey.PUBLIC),"Kode tidak sah atau untuk HP lain. Salin seluruh kode dari penjual.");
    require(prefs(c).edit().putString("grant",grant).commit(),"Gagal menyimpan lisensi. Periksa ruang penyimpanan.");
  }
  static void copy(Kasir k,String name,String text){
    k.getSystemService(android.content.ClipboardManager.class).setPrimaryClip(ClipData.newPlainText(name,text));
    Toast.makeText(k,name+" disalin",Toast.LENGTH_SHORT).show();
  }
  static void show(Kasir k){
    boolean licensed=active(k);String id=device(k),formatted=display(id);
    k.page(licensed?"Lisensi Bizni":"Aktivasi Bizni",false);
    LinearLayout card=k.card();
    k.txt(card,licensed?"Aktif · Pembelian putus":"Lisensi permanen",21,licensed?Kasir.GREEN:Kasir.INK);
    k.hint(card,"Bizni Android 0.11.0 · Satu perangkat · Tanpa langganan");
    if(id.isEmpty()){k.txt(card,"Kode HP belum tersedia. Mulai ulang perangkat atau hubungi penjual.",16,Kasir.RED);}
    else{
      k.hint(card,"Kode perangkat");
      TextView code=k.txt(card,formatted,18,Kasir.INK);code.setTextIsSelectable(true);
      k.button(card,"Salin kode perangkat",false,()->copy(k,"Kode perangkat",formatted));
      if(licensed){
        k.hint(card,"Nomor lisensi  "+saved(k).split("\\.")[2]);
        k.button(card,"Salin kode aktivasi",false,()->copy(k,"Kode aktivasi",saved(k)));
        k.hint(card,"Simpan kode ini secara pribadi untuk aktivasi ulang pada kode perangkat yang sama.");
        k.button(k.foot,"Kembali ke toko",false,k::settings);return;
      }
      k.hint(card,"Kirim kode perangkat kepada penjual. Tempel kode balasan di bawah. Aktivasi bisa dilakukan tanpa internet.");
      EditText input=k.field(card,"Kode aktivasi","",0);
      input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(256)});
      input.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS|InputType.TYPE_TEXT_FLAG_MULTI_LINE);
      input.setSingleLine(false);input.setMaxLines(5);input.setMinLines(2);input.setTextSize(14);
      k.button(card,"Aktifkan lisensi",true,()->{
        activate(k,k.val(input));k.auth();AutoSync.start(k);
        Toast.makeText(k,"Lisensi permanen aktif",Toast.LENGTH_LONG).show();
      });
    }
    if(k.store.number("SELECT count(*) FROM owner")>0){
      LinearLayout old=k.card();
      k.hint(old,"Data toko tetap tersimpan. Pemilik dapat membuat backup sebelum aktivasi.");
      k.button(old,"Backup dengan PIN pemilik",false,()->k.loginForm(true));
    }
  }
}
