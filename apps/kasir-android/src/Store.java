package id.bizni.kasir;

import android.content.Context;
import android.database.Cursor;
import android.database.DatabaseUtils;
import android.database.sqlite.*;
import java.util.*;
import java.security.*;
import javax.crypto.*;
import javax.crypto.spec.*;
import org.json.*;

final class Store extends SQLiteOpenHelper {
  static final String[] TABLES={"products","moves","sales","items","expenses","cart","parties","detail","collections","purchases","refunds","bins","transfers","terms","payouts","credits"};
  static final String[] METHODS={"Tunai","Transfer","QRIS","Piutang","Tunai + Transfer"};
  Store(Context context){this(context,"kasir.sqlite");}
  Store(Context context,String file){super(context,file,null,9);}
  boolean satellite(){return number("SELECT replica FROM network")==1;}
  String group(){return text("SELECT store_id FROM network");}
  long pending(){return number("SELECT count(*) FROM outgoing");}
  boolean empty(){
    if(number("SELECT count(*) FROM branches")!=1)return false;
    for(String name:TABLES)if(number("SELECT count(*) FROM "+name)>0)return false;
    return true;
  }
  public void onConfigure(SQLiteDatabase db){db.setForeignKeyConstraintsEnabled(true);}
  public void onCreate(SQLiteDatabase db){createSchema(db,9);}
  void createSchema(SQLiteDatabase db,int version){
    db.execSQL("CREATE TABLE owner(id INTEGER PRIMARY KEY CHECK(id=1),store TEXT NOT NULL,username TEXT NOT NULL,salt BLOB NOT NULL,hash BLOB NOT NULL,failures INTEGER DEFAULT 0,retry INTEGER DEFAULT 0,negative INTEGER DEFAULT 0)");
    db.execSQL("CREATE TABLE products(id INTEGER PRIMARY KEY,sku TEXT UNIQUE COLLATE NOCASE NOT NULL,name TEXT NOT NULL,price INTEGER NOT NULL CHECK(price>=0),cost INTEGER NOT NULL CHECK(cost>=0),stock INTEGER NOT NULL)");
    db.execSQL("CREATE TABLE moves(id INTEGER PRIMARY KEY,product INTEGER REFERENCES products(id),at INTEGER NOT NULL,qty INTEGER NOT NULL,reason TEXT NOT NULL)");
    db.execSQL("CREATE TABLE cart(product INTEGER PRIMARY KEY REFERENCES products(id),qty INTEGER NOT NULL CHECK(qty BETWEEN 1 AND 1000000))");
    db.execSQL("CREATE TABLE sales(id INTEGER PRIMARY KEY,token TEXT NOT NULL UNIQUE,at INTEGER NOT NULL,subtotal INTEGER NOT NULL,discount INTEGER NOT NULL,tax INTEGER NOT NULL,total INTEGER NOT NULL CHECK(total>=0),paid INTEGER NOT NULL CHECK(paid>=total),method TEXT NOT NULL,note TEXT NOT NULL,void_at INTEGER,reason TEXT)");
    db.execSQL("CREATE INDEX sale_time ON sales(at)");
    db.execSQL("CREATE TABLE items(id INTEGER PRIMARY KEY,sale INTEGER REFERENCES sales(id),product INTEGER REFERENCES products(id),name TEXT NOT NULL,sku TEXT NOT NULL,qty INTEGER NOT NULL CHECK(qty>0),price INTEGER NOT NULL,cost INTEGER NOT NULL,UNIQUE(sale,product))");
    db.execSQL("CREATE TABLE expenses(id INTEGER PRIMARY KEY,at INTEGER NOT NULL,note TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0))");
    db.execSQL("CREATE TABLE draft(id INTEGER PRIMARY KEY CHECK(id=1),token TEXT NOT NULL)");
    db.execSQL("INSERT INTO draft VALUES(1,?)",new Object[]{UUID.randomUUID().toString()});
    onUpgrade(db,1,version);
  }
  static final String[] ROLES={"Kasir","Gudang","Manajer","Admin"};
  String role="",user="";
  boolean owner(){return role.equals("Pemilik");}
  boolean manager(){return owner()||role.equals("Manajer")||role.equals("Admin");}
  boolean inventory(){return !satellite()&&(manager()||role.equals("Gudang"));}
  boolean cashier(){return manager()||role.equals("Kasir");}
  void permit(boolean ok){require(ok,"Akses tidak tersedia untuk peran ini.");}
  void logout(){role=user="";}
  void staff(String name,String pin,String position)throws Exception{
    permit(owner());
    require(name.matches("[a-zA-Z0-9._-]{2,40}")&&pin.matches("[0-9]{6}")&&Arrays.asList(ROLES).contains(position),"Periksa nama pengguna, peran dan PIN.");
    require(!name.equalsIgnoreCase(text("SELECT username FROM owner"))&&number("SELECT count(*) FROM staff WHERE username=?",name)==0,"Nama sudah dipakai.");
    byte[] salt=random(16);
    sql("INSERT INTO staff VALUES(?,?,?,?,1,0,0)",name,salt,derive(pin,salt),position);
  }
  static void migrate3(SQLiteDatabase db){
    db.execSQL("CREATE TABLE branches(id INTEGER PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,active INTEGER CHECK(active IN(0,1)))");
    db.execSQL("CREATE UNIQUE INDEX current_branch ON branches(active) WHERE active=1");
    db.execSQL("INSERT INTO branches VALUES(1,'Utama',1)");
    db.execSQL("CREATE TABLE bins(branch INTEGER REFERENCES branches(id),product INTEGER REFERENCES products(id),units INTEGER NOT NULL,PRIMARY KEY(branch,product))");
    for(String table:new String[]{"sales","moves","expenses","purchases","collections"}){
      db.execSQL("ALTER TABLE "+table+" ADD COLUMN branch INTEGER NOT NULL DEFAULT 1");
      db.execSQL("CREATE TRIGGER locate_"+table+" AFTER INSERT ON "+table+" WHEN (SELECT id FROM branches WHERE active=1)>1 BEGIN UPDATE "+table+" SET branch=(SELECT id FROM branches WHERE active=1) WHERE id=new.id; END");
    }
    db.execSQL("CREATE TABLE transfers(id INTEGER PRIMARY KEY,at INTEGER,src INTEGER REFERENCES branches(id),dst INTEGER REFERENCES branches(id),product INTEGER REFERENCES products(id),units INTEGER CHECK(units>0),operator TEXT)");
    db.execSQL("CREATE TABLE terms(purchase INTEGER PRIMARY KEY REFERENCES purchases(id),deadline TEXT)");
    db.execSQL("CREATE TABLE payouts(id INTEGER PRIMARY KEY,purchase INTEGER REFERENCES terms(purchase),at INTEGER,amount INTEGER CHECK(amount>0),operator TEXT)");
    db.execSQL("CREATE VIEW debts AS SELECT p.id,p.supplier,p.branch,deadline,(p.qty-p.returned)*p.cost-coalesce((SELECT sum(amount) FROM payouts WHERE purchase=p.id),0) due FROM purchases p JOIN terms t ON p.id=t.purchase");
    db.execSQL("CREATE TABLE credits(id INTEGER PRIMARY KEY,item INTEGER REFERENCES items(id),at INTEGER,qty INTEGER CHECK(qty>0),amount INTEGER,vat INTEGER,cash INTEGER,operator TEXT,reason TEXT)");
    db.execSQL("CREATE INDEX credit_item ON credits(item)");
    db.execSQL("DROP VIEW balances");
    db.execSQL("CREATE VIEW balances AS SELECT s.id,customer,total-coalesce((SELECT sum(amount) FROM collections WHERE sale=s.id),0)-coalesce((SELECT sum(c.amount-c.cash) FROM credits c JOIN items i ON c.item=i.id WHERE i.sale=s.id),0) AS due FROM sales s JOIN detail d ON s.id=d.sale WHERE method='Piutang' AND void_at IS NULL");
  }
  long branch(){return number("SELECT id FROM branches WHERE active=1");}
  String location(){return text("SELECT name FROM branches WHERE active=1");}
  void addBranch(String name){
    permit(owner());require(!name.isEmpty()&&number("SELECT count(*) FROM branches WHERE name=?",name)==0,"Nama kosong atau sudah dipakai.");
    sql("INSERT INTO branches(name,active) VALUES(?,0)",name);
  }
  void switchBranch(long dst){
    permit(manager());
    atomic(()->{
      require(shift()==0,"Tutup shift sebelum pindah cabang.");
      require(number("SELECT count(*) FROM cart")==0,"Selesaikan keranjang sebelum pindah cabang.");
      require(number("SELECT count(*) FROM branches WHERE id=? AND active=0",""+dst)==1,"Cabang tidak valid.");
      sql("INSERT INTO bins SELECT ?,id,stock FROM products",branch());
      sql("UPDATE products SET stock=coalesce((SELECT units FROM bins WHERE branch=? AND product=products.id),0)",dst);
      sql("DELETE FROM bins WHERE branch=?",dst);
      sql("UPDATE branches SET active=0 WHERE active=1");sql("UPDATE branches SET active=1 WHERE id=?",dst);
      rotate();
    });
  }
  void transfer(long dst,String sku,long units){
    permit(inventory());
    atomic(()->{
      long item=number("SELECT coalesce(max(id),0) FROM products WHERE sku=? AND stock>=?",sku,""+units);
      require(units>0&&item>0&&dst!=branch(),"Periksa barcode, stok tersedia dan cabang tujuan.");
      long now=System.currentTimeMillis();
      sql("INSERT INTO transfers(at,src,dst,product,units,operator) VALUES(?,?,?,?,?,?)",now,branch(),dst,item,units,user);
      long ref=number("SELECT last_insert_rowid()");
      sql("INSERT OR IGNORE INTO bins VALUES(?,?,0)",dst,item);
      sql("UPDATE bins SET units=units+? WHERE branch=? AND product=?",units,dst,item);
      adjust(item,-units,"Kirim #"+ref+" ke "+text("SELECT name FROM branches WHERE id=?",""+dst));
      sql("INSERT INTO moves(product,at,qty,reason) VALUES(?,?,?,?)",item,now,units,"Terima #"+ref+" dari "+location());
      sql("UPDATE moves SET branch=? WHERE id=last_insert_rowid()",dst);
    });
  }
  void countStock(long site,Map<Long,Long> counts,String note){
    countStock(site,counts,note,null);
  }
  void countStock(long site,Map<Long,Long> counts,String note,Map<Long,Long> before){
    permit(inventory());require(!counts.isEmpty()&&!note.isEmpty(),"Isi stok fisik dan keterangan.");
    atomic(()->{
      require(site==branch(),"Cabang berubah.");
      for(Map.Entry<Long,Long> row:counts.entrySet()){
        long id=row.getKey(),actual=row.getValue();
        require(actual>=0&&actual<=1000000,"Jumlah fisik tidak valid.");
        long current=number("SELECT stock FROM products WHERE id=?",""+id);
        require(before==null||Long.valueOf(current).equals(before.get(id)),"Stok berubah saat opname. Hitung ulang barang yang berubah.");
        long delta=actual-current;
        if(delta!=0)adjust(id,delta,"Opname · "+note+" · "+user);
      }
    });
  }
  void settle(long purchase,long amount){
    permit(manager());
    atomic(()->{
      require(amount>0&&number("SELECT coalesce(max(due),0) FROM debts WHERE id=? AND branch=?",""+purchase,""+branch())>=amount,"Pembayaran melebihi utang atau cabang berbeda.");
      sql("INSERT INTO payouts(purchase,at,amount,operator) VALUES(?,?,?,?)",purchase,System.currentTimeMillis(),amount,user);
    });
  }
  static long share(long value,long part,long whole){
    require(value>=0&&part>=0&&part<=whole&&whole>0,"Nilai retur tidak valid.");
    // The result is bounded by value. BigInteger.longValueExact requires newer Android.
    return java.math.BigInteger.valueOf(value).multiply(java.math.BigInteger.valueOf(part)).divide(java.math.BigInteger.valueOf(whole)).longValue();
  }
  long[] quote(long item,long units){
    permit(manager());
    String k=""+item;
    try(Cursor x=query("SELECT i.sale,i.product,i.qty,i.price,s.total,s.tax,s.subtotal,s.method FROM items i JOIN sales s ON i.sale=s.id WHERE i.id=? AND s.void_at IS NULL AND s.branch=?",k,""+branch())){
      require(x.moveToFirst(),"Nota tidak aktif di cabang ini.");
      String sale=x.getString(0);
      long left=x.getLong(2)-number("SELECT coalesce(sum(qty),0) FROM credits WHERE item=?",k);
      require(units>0&&units<=left,"Jumlah retur melebihi sisa unit.");
      long prev=number("SELECT coalesce(sum(c.qty*i.price),0) FROM credits c JOIN items i ON i.id=c.item WHERE sale=?",sale);
      long next=prev+units*x.getLong(3),total=x.getLong(4),vat=x.getLong(5),base=x.getLong(6);
      long amount=share(total,next,base)-share(total,prev,base);
      long tax=share(vat,next,base)-share(vat,prev,base);
      long due=number("SELECT coalesce(max(due),0) FROM balances WHERE id=?",sale);
      return new long[]{amount,tax,Math.max(0,amount-due),x.getLong(1),x.getLong(0)};
    }
  }
  void returnSale(long item,long units,String why){
    permit(manager());require(!why.isEmpty(),"Isi alasan retur.");
    atomic(()->{
      long[] q=quote(item,units);
      recordCash("Retur #"+q[4],-q[2],0);
      sql("INSERT INTO credits(item,at,qty,amount,vat,cash,operator,reason) VALUES(?,?,?,?,?,?,?,?)",item,System.currentTimeMillis(),units,q[0],q[1],q[2],user,why);
      adjust(q[3],units,"Retur nota #"+q[4]+" · "+why);
    });
  }
  public void onUpgrade(SQLiteDatabase db,int from,int to){
    if(from<2){
    db.execSQL("CREATE TABLE staff(username TEXT PRIMARY KEY COLLATE NOCASE,salt BLOB,hash BLOB,role TEXT,active INTEGER,failures INTEGER,retry INTEGER)");
    db.execSQL("CREATE TABLE parties(id INTEGER PRIMARY KEY,kind TEXT,name TEXT,phone TEXT,UNIQUE(kind,name,phone))");
    db.execSQL("CREATE TABLE detail(sale INTEGER PRIMARY KEY REFERENCES sales(id),customer INTEGER REFERENCES parties(id),operator TEXT)");
    db.execSQL("CREATE TABLE collections(id INTEGER PRIMARY KEY,sale INTEGER REFERENCES sales(id),at INTEGER,amount INTEGER CHECK(amount>0),operator TEXT)");
    db.execSQL("CREATE INDEX paid_sale ON collections(sale)");
    db.execSQL("CREATE TABLE purchases(id INTEGER PRIMARY KEY,supplier INTEGER REFERENCES parties(id),product INTEGER REFERENCES products(id),at INTEGER,qty INTEGER CHECK(qty>0),cost INTEGER CHECK(cost>0),ref TEXT,operator TEXT,returned INTEGER DEFAULT 0 CHECK(returned BETWEEN 0 AND qty))");
    db.execSQL("CREATE TABLE refunds(id INTEGER PRIMARY KEY,purchase INTEGER REFERENCES purchases(id),at INTEGER,qty INTEGER CHECK(qty>0),operator TEXT)");
    db.execSQL("CREATE VIEW balances AS SELECT sales.id,customer,total-coalesce((SELECT sum(amount) FROM collections WHERE sale=sales.id),0) AS due FROM sales JOIN detail ON sales.id=detail.sale WHERE method='Piutang' AND void_at IS NULL");
    }
    if(from<3)migrate3(db);
    if(from<4){
      db.execSQL("CREATE TABLE network(store_id TEXT PRIMARY KEY,replica INTEGER,synced INTEGER)");
      db.execSQL("INSERT INTO network VALUES(?,0,0)",new Object[]{UUID.randomUUID().toString()});
      db.execSQL("CREATE TABLE outgoing(token TEXT PRIMARY KEY REFERENCES sales(token))");
      db.execSQL("CREATE TABLE references_lan(token TEXT PRIMARY KEY REFERENCES sales(token),receipt TEXT UNIQUE)");
    }
    if(from<7&&to>=7)migrate7(db);
    if(from<6)SyncHistory.create(db);
    if(from<5){
      db.execSQL("CREATE TABLE changes(id INTEGER PRIMARY KEY,rev TEXT,received TEXT)");
      db.execSQL("INSERT INTO changes VALUES(1,hex(randomblob(16)),'')");
      List<String> tracked=new ArrayList<>(Arrays.asList(TABLES));
      tracked.add("branches");tracked.add("owner");
      for(String table:tracked)for(String op:new String[]{"INSERT","UPDATE","DELETE"}){
        db.execSQL("CREATE TRIGGER revision_"+table+op+" AFTER "+op+" ON "+table+" BEGIN UPDATE changes SET rev=hex(randomblob(16)) WHERE id=1; END");
      }
    }
    if(from<8&&to>=8)migrate8(db);
    if(from<9&&to>=9)db.execSQL("CREATE TABLE purchase_drafts(branch INTEGER NOT NULL,supplier INTEGER NOT NULL,ref TEXT NOT NULL,deadline TEXT,entries TEXT NOT NULL,PRIMARY KEY(branch,supplier))");
  }
  static void migrate8(SQLiteDatabase db){
    for(String name:new String[]{"reorder","bulk_qty","bulk_price","member_price"})
      db.execSQL("ALTER TABLE products ADD COLUMN "+name+" INTEGER NOT NULL DEFAULT 0 CHECK("+name+">=0)");
    db.execSQL("ALTER TABLE parties ADD COLUMN member INTEGER NOT NULL DEFAULT 0 CHECK(member IN (0,1))");
    db.execSQL("ALTER TABLE purchases ADD COLUMN batch INTEGER NOT NULL DEFAULT 0");
    db.execSQL("UPDATE purchases SET batch=id");
    db.execSQL("CREATE INDEX purchase_batch ON purchases(batch)");
    db.execSQL("CREATE INDEX supplier_ref ON purchases(supplier,branch,ref COLLATE NOCASE)");
    db.execSQL("UPDATE changes SET rev=hex(randomblob(16)),received=''");
  }
  void saveProduct(long id,String sku,String name,long price,long cost,long stock,long reorder,long min,long bulk,long member){
    require(reorder>=0&&reorder<=1000000&&min>=0&&min<=1000000&&bulk>=0&&member>=0&&bulk<=price&&member<=price,"Periksa batas stok dan harga khusus.");
    require((min==0&&bulk==0)||(min>=2&&bulk>0),"Isi harga grosir dan minimal 2 unit, atau kosongkan keduanya.");
    atomic(()->{
      product(id,sku,name,price,cost,stock);
      sql("UPDATE products SET reorder=?,bulk_qty=?,bulk_price=?,member_price=? WHERE sku=?",reorder,min,bulk,member,sku);
    });
  }
  void membership(long id,boolean enabled){
    permit(manager()&&!satellite());
    atomic(()->{
      require(number("SELECT count(*) FROM parties WHERE kind='Pelanggan' AND id=?",""+id)==1,"Pelanggan tidak ditemukan.");
      sql("UPDATE parties SET member=? WHERE id=?",enabled?1:0,id);rotate();
    });
  }
  static final String TIER="min(price,CASE WHEN bulk_price>0 AND qty>=bulk_qty THEN bulk_price ELSE price END,CASE WHEN member_price>0 AND EXISTS(SELECT 1 FROM parties WHERE id=? AND member=1 AND kind='Pelanggan') THEN member_price ELSE price END)";
  static final String BASKET=" FROM cart JOIN products ON products.id=cart.product";
  long subtotal(long customer){
    return number("SELECT coalesce(sum(qty*("+TIER+"-cut)),0)"+BASKET,""+customer);
  }
  static final class Line {
    final String sku;final long units,cost;
    Line(String sku,long units,long cost){
      require(!sku.trim().isEmpty()&&units>0&&units<=1000000&&cost>0&&cost<=1000000000,"Isi SKU, jumlah dan harga beli satuan.");
      this.sku=sku.trim();this.units=units;this.cost=cost;
    }
  }
  void resetPin(String name,String pin)throws Exception{
    permit(owner());
    require(pin.matches("[0-9]{6}"),"Gunakan PIN 6 angka.");
    byte[] salt=random(16),hash=derive(pin,salt);
    if(user.equalsIgnoreCase(name))sql("UPDATE owner SET salt=?,hash=?,failures=0,retry=0",salt,hash);
    else{
      require(number("SELECT count(*) FROM staff WHERE username=?",name)==1,"Karyawan tidak ditemukan.");
      sql("UPDATE staff SET salt=?,hash=?,failures=0,retry=0 WHERE username=?",salt,hash,name);
    }
  }
  void changeRole(String name,String position){
    permit(owner());
    require(Arrays.asList(ROLES).contains(position),"Peran tidak tersedia.");
    atomic(()->{
      require(number("SELECT count(*) FROM shifts WHERE closed IS NULL AND operator=? COLLATE NOCASE",name)==0,"Tutup shift karyawan terlebih dahulu.");
      sql("UPDATE staff SET role=? WHERE username=?",position,name);
    });
  }
  void saveInvoice(long site,long supplier,Collection<Line> lines,String ref,String deadline){
    permit(inventory());
    require(branch()==site&&lines.size()<=500,"Periksa cabang dan isi faktur.");
    if(lines.isEmpty()){dropInvoice(site,supplier);return;}
    JSONArray data=new JSONArray();
    for(Line line:lines)data.put(new JSONArray().put(line.sku).put(line.units).put(line.cost));
    sql("INSERT OR REPLACE INTO purchase_drafts VALUES(?,?,?,?,?)",site,supplier,ref,deadline,data.toString());
  }
  String[] readInvoice(long site,long supplier,Map<String,Line> lines){
    permit(inventory());
    try(Cursor row=query("SELECT ref,deadline,entries FROM purchase_drafts WHERE branch=? AND supplier=?",""+site,""+supplier)){
      if(!row.moveToFirst())return null;
      JSONArray data=new JSONArray(row.getString(2));
      for(int i=0;i<data.length();i++){
        JSONArray item=data.getJSONArray(i);
        Line line=new Line(item.getString(0),item.getLong(1),item.getLong(2));
        lines.put(line.sku,line);
      }
      return new String[]{row.getString(0),row.getString(1)};
    }catch(JSONException e){throw new IllegalArgumentException("Draf pembelian tidak terbaca.");}
  }
  void dropInvoice(long site,long supplier){
    permit(inventory());
    sql("DELETE FROM purchase_drafts WHERE branch=? AND supplier=?",site,supplier);
  }
  void finishInvoice(long site,long supplier,List<Line> lines,String ref,String deadline){
    atomic(()->{
      require(number("SELECT count(*) FROM purchase_drafts WHERE branch=? AND supplier=?",""+site,""+supplier)==1,"Faktur sudah diproses atau draf berubah.");
      receive(site,supplier,lines,ref,deadline);
      dropInvoice(site,supplier);
    });
  }
  void receive(long site,long supplier,List<Line> lines,String reference,String deadline){
    permit(inventory());
    require(!lines.isEmpty(),"Tambahkan barang ke faktur.");
    String ref=reference.trim();
    atomic(()->{
      require(branch()==site,"Cabang berubah. Periksa faktur kembali.");
      require(number("SELECT count(*) FROM parties WHERE id=? AND kind='Supplier'",""+supplier)==1,"Pilih supplier.");
      require(ref.isEmpty()||number("SELECT count(*) FROM purchases WHERE supplier=? AND branch=? AND ref=? COLLATE NOCASE",""+supplier,""+site,ref)==0,"Nomor faktur sudah tersimpan untuk supplier ini.");
      long batch=0,now=System.currentTimeMillis(),total=0;
      Set<Long> seen=new HashSet<>();
      for(Line line:lines){
        long product=number("SELECT coalesce(max(id),0) FROM products WHERE sku=?",line.sku);
        require(product>0,"SKU tidak ditemukan · "+line.sku);
        require(seen.add(product),"SKU ganda · "+line.sku);
        total=Math.addExact(total,line.units*line.cost);
        sql("INSERT INTO purchases(supplier,product,at,qty,cost,ref,operator) VALUES(?,?,?,?,?,?,?)",supplier,product,now,line.units,line.cost,ref,user);
        long id=number("SELECT last_insert_rowid()");
        if(batch==0)batch=id;
        sql("UPDATE purchases SET batch=? WHERE id=?",batch,id);
        if(deadline!=null)sql("INSERT INTO terms VALUES(?,?)",id,deadline);
        sql("UPDATE products SET cost=? WHERE id=?",line.cost,product);
        adjust(product,line.units,"Faktur #"+batch+" · "+ref+" · "+user);
      }
    });
  }
  void payInvoice(long batch,long amount){
    permit(manager()&&!satellite());
    atomic(()->{
      long left=amount;
      require(left>0,"Isi nominal pembayaran.");
      try(Cursor c=query("SELECT d.id,d.due FROM debts d JOIN purchases p ON d.id=p.id WHERE p.batch=? AND p.branch=? AND d.due>0 ORDER BY d.id",""+batch,""+branch())){
        while(left>0&&c.moveToNext()){
          long part=Math.min(left,c.getLong(1));settle(c.getLong(0),part);left-=part;
        }
      }
      require(left==0,"Pembayaran melebihi utang faktur.");
    });
  }
  static final String[] LOCAL={"shifts","drawer","held","held_items"};
  static void migrate7(SQLiteDatabase db){
    db.execSQL("ALTER TABLE cart ADD COLUMN cut INTEGER NOT NULL DEFAULT 0 CHECK(cut>=0)");
    db.execSQL("ALTER TABLE items ADD COLUMN cut INTEGER NOT NULL DEFAULT 0 CHECK(cut>=0)");
    db.execSQL("ALTER TABLE sales ADD COLUMN bank INTEGER NOT NULL DEFAULT 0 CHECK(bank>=0 AND bank<=total)");
    db.execSQL("CREATE TABLE shifts(id INTEGER PRIMARY KEY,branch INTEGER NOT NULL,operator TEXT NOT NULL,opened INTEGER NOT NULL,opening INTEGER NOT NULL CHECK(opening>=0),closed INTEGER,actual INTEGER,expected INTEGER,closer TEXT)");
    db.execSQL("CREATE UNIQUE INDEX one_open ON shifts((1)) WHERE closed IS NULL");
    db.execSQL("CREATE TABLE drawer(id INTEGER PRIMARY KEY,session INTEGER NOT NULL REFERENCES shifts(id),at INTEGER NOT NULL,label TEXT NOT NULL,cash INTEGER NOT NULL,bank INTEGER NOT NULL)");
    db.execSQL("CREATE INDEX drawer_session ON drawer(session)");
    db.execSQL("CREATE TABLE held(id INTEGER PRIMARY KEY,branch INTEGER NOT NULL,at INTEGER NOT NULL,label TEXT NOT NULL,operator TEXT NOT NULL)");
    db.execSQL("CREATE TABLE held_items(ticket INTEGER REFERENCES held(id) ON DELETE CASCADE,product INTEGER,sku TEXT,qty INTEGER,cut INTEGER,PRIMARY KEY(ticket,product))");
  }
  long shift(){return number("SELECT coalesce(max(id),0) FROM shifts WHERE closed IS NULL");}
  void openShift(long opening){
    permit(cashier());
    atomic(()->{
      require(opening>=0&&shift()==0,"Periksa modal atau tutup shift aktif.");
      sql("INSERT INTO shifts(branch,operator,opened,opening) VALUES(?,?,?,?)",branch(),user,System.currentTimeMillis(),opening);
      rotate();
    });
  }
  void checkShift(){
    permit(cashier());
    require(number("SELECT count(*) FROM shifts WHERE closed IS NULL AND branch=? AND operator=?",""+branch(),user)==1,"Buka shift atas nama Anda di cabang ini dahulu.");
  }
  void recordCash(String label,long cash,long bank){
    long id=shift();
    if(id!=0)sql("INSERT INTO drawer(session,at,label,cash,bank) VALUES(?,?,?,?,?)",id,System.currentTimeMillis(),label,cash,bank);
  }
  long expected(long id){
    return number("SELECT opening+coalesce((SELECT sum(cash) FROM drawer WHERE session=shifts.id),0) FROM shifts WHERE id=?",""+id);
  }
  void closeShift(long id,long actual){
    permit(cashier());
    atomic(()->{
      require(id>0&&id==shift()&&actual>=0,"Shift sudah berubah atau nominal salah.");
      if(!manager())checkShift();
      require(number("SELECT count(*) FROM cart")==0,"Tahan atau selesaikan keranjang dahulu.");
      sql("UPDATE shifts SET closed=?,actual=?,expected=?,closer=? WHERE id=?",System.currentTimeMillis(),actual,expected(id),user,id);
      rotate();
    });
  }
  void park(String label){
    permit(cashier());
    atomic(()->{
      require(number("SELECT count(*) FROM cart")>0,"Keranjang kosong.");
      sql("INSERT INTO held(branch,at,label,operator) VALUES(?,?,?,?)",branch(),System.currentTimeMillis(),label,user);
      sql("INSERT INTO held_items SELECT ?,product,sku,qty,cut FROM cart JOIN products ON products.id=product",number("SELECT last_insert_rowid()"));
      sql("DELETE FROM cart");rotate();
    });
  }
  void resumeCart(long id){
    permit(cashier());
    atomic(()->{
      require(number("SELECT count(*) FROM cart")==0,"Tahan keranjang aktif dahulu.");
      require(number("SELECT count(*) FROM held WHERE id=? AND branch=?",""+id,""+branch())==1,"Transaksi tidak ditemukan di cabang ini.");
      require(number("SELECT count(*) FROM held_items h LEFT JOIN products p ON p.id=h.product WHERE ticket=? AND (p.id IS NULL OR p.sku<>h.sku OR h.cut>=p.price)",""+id)==0,"SKU atau harga berubah. Periksa katalog.");
      sql("INSERT INTO cart SELECT product,qty,cut FROM held_items WHERE ticket=?",id);
      sql("DELETE FROM held WHERE id=?",id);rotate();
    });
  }
  void discountItem(long id,long amount){
    permit(cashier());
    atomic(()->{
      require(amount>=0&&amount<number("SELECT "+TIER+BASKET+" WHERE product=?","0",""+id),"Diskon per unit harus di bawah harga jual.");
      sql("UPDATE cart SET cut=? WHERE product=?",amount,id);rotate();
    });
  }
  static final String MIX="Tunai + Transfer";
  static void validateBank(String method,long sum,long bank){
    require(MIX.equals(method)?bank>0&&bank<sum:bank==0,"Bagian transfer harus di atas nol dan di bawah total.");
  }
  boolean linkedWorker;
  String revision(){return text("SELECT rev FROM changes");}
  String received(){return text("SELECT received FROM changes");}
  long party(String kind,String name,String phone){
    permit(!satellite());
    permit(kind.equals("Supplier")?inventory():cashier());
    require(!name.isEmpty(),"Isi nama.");
    require(number("SELECT count(*) FROM parties WHERE kind=? AND name=? AND phone=?",kind,name,phone)==0,"Kontak sudah ada.");
    sql("INSERT INTO parties(kind,name,phone) VALUES(?,?,?)",kind,name,phone);
    return number("SELECT last_insert_rowid()");
  }
  void buy(long supplier,String sku,long units,long cost,String ref){
    buy(supplier,sku,units,cost,ref,null);
  }
  void buy(long supplier,String sku,long units,long cost,String ref,String deadline){
    receive(branch(),supplier,Collections.singletonList(new Line(sku,units,cost)),ref,deadline);
  }
  void giveBack(long id,long qty){
    permit(inventory());
    atomic(()->{
      require(qty>0&&number("SELECT qty-returned FROM purchases WHERE id=?",""+id)>=qty,"Jumlah retur tidak valid.");
      require(number("SELECT branch FROM purchases WHERE id=?",""+id)==branch(),"Cabang berbeda.");
      require(number("SELECT count(*) FROM debts WHERE id=? AND due < ?*(SELECT cost FROM purchases WHERE id=?)",""+id,""+qty,""+id)==0,"Retur melebihi saldo utang. Periksa pembayaran sebelumnya.");
      long item=number("SELECT product FROM purchases WHERE id=?",""+id);
      require(number("SELECT stock FROM products WHERE id=?",""+item)>=qty,"Stok tidak cukup untuk retur.");
      sql("UPDATE purchases SET returned=returned+? WHERE id=?",qty,id);
      sql("INSERT INTO refunds(purchase,at,qty,operator) VALUES(?,?,?,?)",id,System.currentTimeMillis(),qty,user);
      adjust(item,-qty,"Retur pembelian #"+id);
    });
  }
  void collect(long sale,long amount){
    permit(cashier()&&!satellite());
    atomic(()->{
      long due=number("SELECT coalesce(max(due),0) FROM balances WHERE id=?",""+sale);
      require(amount>0&&amount<=due,"Nominal harus positif dan tidak melebihi sisa piutang.");
      recordCash("Cicilan #"+sale,amount,0);
      if(shift()!=0&&!manager())checkShift();
      sql("INSERT INTO collections(sale,at,amount,operator) VALUES(?,?,?,?)",sale,System.currentTimeMillis(),amount,user);
    });
  }
  SQLiteDatabase db(){return getWritableDatabase();}
  Cursor query(String sql,String... args){return db().rawQuery(sql,args);}
  long number(String sql,String... args){return DatabaseUtils.longForQuery(db(),sql,args);}
  String text(String sql,String... args){return DatabaseUtils.stringForQuery(db(),sql,args);}
  void sql(String sql,Object... args){db().execSQL(sql,args);}
  void atomic(Runnable task){
    SQLiteDatabase db=db();db.beginTransaction();
    try{task.run();db.setTransactionSuccessful();}finally{db.endTransaction();}
  }
  static void require(boolean condition,String error){if(!condition)throw new IllegalArgumentException(error);}
  static byte[] random(int length){byte[] bytes=new byte[length];new SecureRandom().nextBytes(bytes);return bytes;}
  static byte[] derive(String secret,byte[] salt)throws GeneralSecurityException{
    PBEKeySpec spec=new PBEKeySpec(secret.toCharArray(),salt,210000,256);
    try{return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();}finally{spec.clearPassword();}
  }
  void setup(String name,String username,String pin)throws Exception{
    require(!name.isEmpty()&&!username.isEmpty()&&pin.matches("[0-9]{6}"),"Isi toko, pengguna dan PIN 6 angka.");
    byte[] salt=random(16);sql("INSERT INTO owner(id,store,username,salt,hash) VALUES(1,?,?,?,?)",name,username,salt,derive(pin,salt));
    user=username;role="Pemilik";
  }
  void login(String name,String pin)throws Exception{
    logout();
    boolean main=name.equalsIgnoreCase(text("SELECT username FROM owner"));
    try(Cursor c=main?query("SELECT username,salt,hash,failures,retry FROM owner"):query("SELECT username,salt,hash,failures,retry,role FROM staff WHERE username=? AND active=1",name)){
      require(c.moveToFirst(),"Nama pengguna atau PIN salah.");long now=System.currentTimeMillis();
      require(now>=c.getLong(4),"Tunggu satu menit sebelum mencoba lagi.");
      boolean ok=MessageDigest.isEqual(derive(pin,c.getBlob(1)),c.getBlob(2))&&name.equalsIgnoreCase(c.getString(0));
      if(!ok){
        int fails=c.getInt(3)+1;
        sql(main?"UPDATE owner SET failures=?,retry=? WHERE username=? COLLATE NOCASE":"UPDATE staff SET failures=?,retry=? WHERE username=?",fails%5,fails>=5?now+60000:0,c.getString(0));
        throw new IllegalArgumentException(fails>=5?"PIN salah 5 kali. Tunggu satu menit.":"Nama pengguna atau PIN salah.");
      }
      user=c.getString(0);role=main?"Pemilik":c.getString(5);
      sql(main?"UPDATE owner SET failures=0,retry=0 WHERE username=?":"UPDATE staff SET failures=0,retry=0 WHERE username=?",user);
    }
  }
  void rotate(){sql("UPDATE draft SET token=?",UUID.randomUUID().toString());}
  String token(){return text("SELECT token FROM draft");}
  void product(long id,String sku,String name,long price,long cost,long stock){
    permit(inventory());
    require(!sku.isEmpty()&&!name.isEmpty()&&price>0,"Isi SKU, nama dan harga jual.");
    atomic(()->{
      require(number("SELECT count(*) FROM products WHERE sku=? AND id<>?",sku,""+id)==0,"SKU atau barcode sudah dipakai.");
      if(id==0){
        sql("INSERT INTO products(sku,name,price,cost,stock) VALUES(?,?,?,?,?)",sku,name,price,cost,stock);
        sql("INSERT INTO moves(product,at,qty,reason) VALUES(last_insert_rowid(),?,?,?)",System.currentTimeMillis(),stock,"Stok awal");
      }else sql("UPDATE products SET sku=?,name=?,price=?,cost=? WHERE id=?",sku,name,price,cost,id);
      rotate();
    });
  }
  void adjust(long id,long delta,String reason){
    permit(inventory());
    require(delta!=0&&!reason.isEmpty(),"Isi jumlah dan alasan perubahan.");
    atomic(()->{
      sql("UPDATE products SET stock=stock+? WHERE id=?",delta,id);
      sql("INSERT INTO moves(product,at,qty,reason) VALUES(?,?,?,?)",id,System.currentTimeMillis(),delta,reason);
      rotate();
    });
  }
  void quantity(long id,long qty){
    permit(cashier());
    require(qty>=0&&qty<=1000000,"Jumlah di luar batas.");
    atomic(()->{
      if(qty==0)sql("DELETE FROM cart WHERE product=?",id);
      else{
        sql("INSERT OR IGNORE INTO cart(product,qty) VALUES(?,?)",id,qty);
        sql("UPDATE cart SET qty=? WHERE product=?",qty,id);
      }
      rotate();
    });
  }
  void clear(){
    permit(cashier());atomic(()->{sql("DELETE FROM cart");rotate();});}
  long subtotal(){return subtotal(0);}
  static long total(long sub,long disc,long tax){
    require(disc>=0&&disc<=sub&&tax>=0&&tax<=100,"Periksa diskon dan pajak (0–100%).");
    long base=sub-disc;
    return Math.addExact(base,Math.addExact(Math.multiplyExact(base,tax),50)/100);
  }
  long checkout(String token,long discount,long percent,long paid,String method,String note){
    return checkout(token,discount,percent,paid,method,note,0);
  }
  long checkout(String token,long discount,long percent,long paid,String method,String note,long customer){
    return checkout(token,discount,percent,paid,method,note,customer,0);
  }
  long checkout(String token,long discount,long percent,long paid,String method,String note,long customer,long bank){
    permit(cashier());
    long[] result={0};
    atomic(()->{
      long prior=number("SELECT coalesce(max(id),0) FROM sales WHERE token=?",token);
      if(prior!=0){result[0]=prior;return;}
      checkShift();
      require(number("SELECT count(*)"+BASKET+" WHERE cut>="+TIER,""+customer)==0,"Diskon tambahan terlalu besar untuk harga khusus. Kurangi diskon barang.");
      require(token.equals(token()),"Keranjang berubah. Buka ulang pembayaran.");
      require(number("SELECT count(*) FROM cart")>0,"Keranjang kosong.");
      require(number("SELECT negative FROM owner")==1||number("SELECT count(*) FROM cart JOIN products ON product=products.id WHERE stock<qty")==0,"Stok kurang. Periksa jumlah atau aktifkan stok minus di Toko.");
      long sub=subtotal(customer),sum=total(sub,discount,percent);
      validateBank(method,sum,bank);
      require(Arrays.asList(METHODS).contains(method)&&paid>=sum,"Uang diterima kurang.");
      require(!method.equals("Piutang")||customer>0,"Pilih pelanggan untuk piutang.");
      if(customer!=0)require(number("SELECT count(*) FROM parties WHERE kind='Pelanggan' AND id=?",""+customer)==1,"Pelanggan tidak valid.");
      long now=System.currentTimeMillis();
      sql("INSERT INTO sales(token,at,subtotal,discount,tax,total,paid,method,note) VALUES(?,?,?,?,?,?,?,?,?)",token,now,sub,discount,sum-(sub-discount),sum,paid,method,note);
      long sale=number("SELECT last_insert_rowid()");
      if(bank>0)sql("UPDATE sales SET bank=? WHERE id=?",bank,sale);
      recordCash("Jual "+token,method.equals("Tunai")||MIX.equals(method)?sum-bank:0,method.equals("Transfer")?sum:bank);
      if(satellite()){
        sql("INSERT INTO outgoing VALUES(?)",token);
        sql("INSERT INTO references_lan VALUES(?,?)",token,"HP-"+token.replace("-","").substring(0,16).toUpperCase(Locale.ROOT));
      }
      sql("INSERT INTO detail VALUES(?,?,?)",sale,customer==0?null:customer,user);
      sql("INSERT INTO items(sale,product,name,sku,qty,price,cost,cut) SELECT ?,product,name,sku,qty,"+TIER+"-cut,cost,price-("+TIER+"-cut)"+BASKET,sale,customer,customer);
      sql("INSERT INTO moves(product,at,qty,reason) SELECT product,?,-qty,? FROM cart",now,"Penjualan #"+sale);
      sql("UPDATE products SET stock=stock-(SELECT qty FROM cart WHERE product=products.id) WHERE id IN(SELECT product FROM cart)");
      sql("DELETE FROM cart");rotate();result[0]=sale;
    });
    return result[0];
  }
  void cancel(long id,String reason){
    permit(!satellite());
    permit(manager());
    require(!reason.isEmpty(),"Isi alasan pembatalan.");
    atomic(()->{
      require(number("SELECT count(*) FROM sales WHERE id=? AND void_at IS NULL",""+id)==1,"Nota sudah dibatalkan.");
      long now=System.currentTimeMillis();
      require(number("SELECT count(*) FROM collections WHERE sale=?",""+id)==0,"Nota dengan cicilan tidak bisa dibatalkan.");
      require(number("SELECT branch FROM sales WHERE id=?",""+id)==branch()&&number("SELECT count(*) FROM credits JOIN items ON items.id=credits.item WHERE sale=?",""+id)==0,"Nota beda cabang atau pernah diretur.");
      try(Cursor r=query("SELECT method,total,bank FROM sales WHERE id=?",""+id)){
        r.moveToFirst();String m=r.getString(0);long total=r.getLong(1),bank=r.getLong(2);
        recordCash("Batal #"+id,m.equals("Tunai")||MIX.equals(m)?bank-total:0,m.equals("Transfer")?-total:-bank);
      }
      sql("UPDATE sales SET void_at=?,reason=? WHERE id=?",now,reason,id);
      sql("INSERT INTO moves(product,at,qty,reason) SELECT product,?,qty,? FROM items WHERE sale=?",now,"Batal #"+id,id);
      sql("UPDATE products SET stock=stock+(SELECT qty FROM items WHERE sale=? AND product=products.id) WHERE id IN(SELECT product FROM items WHERE sale=?)",id,id);
      rotate();
    });
  }
  // Portable, authenticated data backup. The replacement device retains its own owner PIN.
  byte[] backup(String secret)throws Exception{
    permit(owner());
    return archive(secret);
  }
  void integrity(){
    require("ok".equals(text("PRAGMA quick_check")),"Pemeriksaan database gagal. Simpan salinan lama.");
    try(Cursor c=query("PRAGMA foreign_key_check")){
      require(!c.moveToFirst(),"Relasi data tidak lengkap.");
    }
  }
  static final String[] HISTORY={"tills","timeline","unconfirmed"};
  private byte[] archive(String secret)throws Exception{
    JSONObject doc;
    SQLiteDatabase source=db();source.beginTransactionNonExclusive();
    try{
      integrity();
      doc=exportRows().put("version",8).put("purchase_drafts",rows("purchase_drafts")).put("savedAt",System.currentTimeMillis());
      for(String table:LOCAL)doc.put(table,rows(table));
      for(String table:HISTORY)doc.put(table,rows(table));
      source.setTransactionSuccessful();
    }finally{source.endTransaction();}
    return seal(doc,secret);
  }
  static byte[] scheduled(Context context,String secret)throws Exception{
    try(Store s=new Store(context)){
      return s.archive(secret);
    }
  }
  JSONObject snapshot()throws Exception{
    permit(owner()||linkedWorker);
    return exportRows();
  }
  private JSONObject exportRows()throws Exception{
    JSONObject doc=new JSONObject().put("version",4).put("store",text("SELECT store FROM owner")).put("negative",number("SELECT negative FROM owner"));
    JSONArray sites=new JSONArray();
    try(Cursor x=query("SELECT id,name,active FROM branches ORDER BY id")){while(x.moveToNext())sites.put(new JSONArray().put(x.getLong(0)).put(x.getString(1)).put(x.getInt(2)));}
    doc.put("sites",sites);
    for(String table:TABLES)doc.put(table,rows(table));
    JSONArray queue=new JSONArray(),refs=new JSONArray();
    try(Cursor x=query("SELECT token FROM outgoing")){while(x.moveToNext())queue.put(x.getString(0));}
    try(Cursor x=query("SELECT token,receipt FROM references_lan")){while(x.moveToNext())refs.put(new JSONArray().put(x.getString(0)).put(x.getString(1)));}
    return doc.put("group",group()).put("replica",satellite()).put("queue",queue).put("refs",refs);
  }
  private JSONArray rows(String table)throws Exception{
      JSONArray rows=new JSONArray();
      try(Cursor c=query("SELECT * FROM "+table+" ORDER BY 1")){
        while(c.moveToNext()){
          JSONArray row=new JSONArray();
          for(int i=0;i<c.getColumnCount();i++){
            if(c.isNull(i))row.put(JSONObject.NULL);
            else if(c.getType(i)==Cursor.FIELD_TYPE_INTEGER)row.put(c.getLong(i));
            else row.put(c.getString(i));
          }
          rows.put(row);
        }
      }
    return rows;
  }
  static byte[] seal(JSONObject doc,String secret)throws Exception{
    require(secret.length()>=8,"Kata sandi minimal 8 karakter.");
    byte[] salt=random(16);Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.ENCRYPT_MODE,new SecretKeySpec(derive(secret,salt),"AES"));
    byte[] iv=cipher.getIV(),body=cipher.doFinal(doc.toString().getBytes("UTF-8"));
    require(iv.length==12&&body.length<16000000,"Ukuran backup melampaui batas.");
    return java.nio.ByteBuffer.allocate(28+body.length).put(salt).put(iv).put(body).array();
  }
  void restore(byte[] data,String secret)throws Exception{
    permit(owner());
    importDoc(open(data,secret),false);
  }
  static JSONObject open(byte[] data,String secret)throws Exception{
    require(data.length>44&&data.length<=16000028,"File backup tidak valid.");
    Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.DECRYPT_MODE,new SecretKeySpec(derive(secret,Arrays.copyOf(data,16)),"AES"),new GCMParameterSpec(128,data,16,12));
    return new JSONObject(new String(cipher.doFinal(data,28,data.length-28),"UTF-8"));
  }
  void importDoc(JSONObject doc,boolean sync)throws Exception{
    permit(owner()||(sync&&linkedWorker));
    require(doc.getInt("version")>=1&&doc.getInt("version")<=(sync?4:8),"Versi backup tidak sesuai.");
    SQLiteDatabase database=db();database.beginTransaction();
    try{
      if(sync){
        require(empty()||(satellite()&&group().equals(doc.getString("group"))),"Identitas toko berbeda.");
        require(number("SELECT count(*) FROM cart")==0,"Selesaikan keranjang.");
        sql("DELETE FROM outgoing");sql("DELETE FROM references_lan");
        for(int i=TABLES.length-1;i>=0;i--)sql("DELETE FROM "+TABLES[i]);
      }
      require(sync||number("SELECT count(*) FROM branches")==1,"Pulihkan di toko tanpa cabang tambahan.");
      long active=1;
      if(doc.getInt("version")>=3){
        JSONArray sites=doc.getJSONArray("sites");
        sql("DELETE FROM branches");
        for(int i=0;i<sites.length();i++){
          JSONArray site=sites.getJSONArray(i);
          if(site.getInt(2)==1)active=site.getLong(0);
          sql("INSERT INTO branches VALUES(?,?,0)",site.getLong(0),site.getString(1));
        }
      }
      for(String table:TABLES)require(number("SELECT count(*) FROM "+table)==0,"Pulihkan hanya ke toko kosong agar data tidak tertimpa.");
      List<String> source=new ArrayList<>(Arrays.asList(TABLES));
      if(!sync){
        require(number("SELECT count(*) FROM purchase_drafts")==0,"Selesaikan draf pembelian terlebih dahulu.");
        if(doc.getInt("version")>=8)source.add("purchase_drafts");
        for(String table:HISTORY)require(number("SELECT count(*) FROM "+table)==0,"Gunakan toko kosong tanpa riwayat sinkronisasi.");
        for(String table:LOCAL)require(number("SELECT count(*) FROM "+table)==0,"Gunakan toko kosong tanpa shift.");
        if(doc.getInt("version")>=6)source.addAll(Arrays.asList(LOCAL));
        if(doc.getInt("version")>=5)source.addAll(Arrays.asList(HISTORY));
      }
      for(String table:source){
        if(doc.getInt("version")==1&&table.equals("parties"))break;
        if(doc.getInt("version")<3&&table.equals("bins"))break;
        JSONArray rows=doc.getJSONArray(table);
        int width;
        try(Cursor c=query("SELECT * FROM "+table+" LIMIT 0")){width=c.getColumnCount();}
        String marks=String.join(",",Collections.nCopies(width,"?"));
        for(int i=0;i<rows.length();i++){
          JSONArray row=rows.getJSONArray(i);
          if(doc.getInt("version")<3&&Arrays.asList("sales","moves","expenses","purchases","collections").contains(table))row.put(1);
          if(row.length()==width-1&&Arrays.asList("cart","items","sales").contains(table)&&doc.getInt("version")<6)row.put(0);
          if(doc.getInt("version")<7){
            if(table.equals("products")&&row.length()==width-4)for(int j=0;j<4;j++)row.put(0);
            if(table.equals("parties")&&row.length()==width-1)row.put(0);
            if(table.equals("purchases")&&row.length()==width-1)row.put(row.getLong(0));
          }
          require(row.length()==width,"Struktur backup tidak cocok.");
          Object[] args=new Object[width];for(int j=0;j<width;j++)args[j]=row.isNull(j)?null:row.get(j);
          sql("INSERT INTO "+table+" VALUES("+marks+")",args);
        }
      }
      if(sync)require(number("SELECT count(*) FROM shifts WHERE closed IS NULL AND branch<>?",""+active)==0,"Tutup shift dahulu sebelum mengikuti perubahan cabang.");
      sql("UPDATE branches SET active=1 WHERE id=?",active);branch();
      sql("UPDATE owner SET store=?,negative=?",doc.getString("store"),doc.getInt("negative"));
      if(doc.getInt("version")>=4){
        sql("UPDATE network SET store_id=?,replica=?,synced=?",doc.getString("group"),(sync||doc.getBoolean("replica"))?1:0,sync?System.currentTimeMillis():0);
        JSONArray queue=doc.getJSONArray("queue"),refs=doc.getJSONArray("refs");
        for(int i=0;i<queue.length();i++)sql("INSERT INTO outgoing VALUES(?)",queue.getString(i));
        for(int i=0;i<refs.length();i++)sql("INSERT INTO references_lan VALUES(?,?)",refs.getJSONArray(i).getString(0),refs.getJSONArray(i).getString(1));
      }
      sql("UPDATE changes SET received=?",sync?doc.optString("revision",""):"");
      require(number("SELECT count(*) FROM sales s WHERE s.total<>s.subtotal-s.discount+s.tax OR s.subtotal<>coalesce((SELECT sum(i.qty*i.price) FROM items i WHERE i.sale=s.id),-1) OR s.discount<0 OR s.discount>s.subtotal OR s.tax<0 OR (s.method='Tunai + Transfer' AND (s.bank<=0 OR s.bank>=s.total)) OR (s.method<>'Tunai + Transfer' AND s.bank<>0)")==0,"Rincian dan total nota tidak sesuai. Data lama dipertahankan.");
      if(!sync){
        sql("UPDATE tills SET online=0");
        integrity();
      }
      rotate();database.setTransactionSuccessful();
    }finally{database.endTransaction();}
  }
}
