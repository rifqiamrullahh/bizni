package id.bizni.kasir;

import android.hardware.Camera;
import android.view.*;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;

@SuppressWarnings("deprecation")
final class ScannerView extends SurfaceView implements SurfaceHolder.Callback {
  final Kasir host;
  Camera camera;
  final AtomicBoolean decoding=new AtomicBoolean();
  ScannerView(Kasir activity){
    super(activity);host=activity;getHolder().addCallback(this);
  }
  public void surfaceCreated(SurfaceHolder holder){
    try{
      Camera.CameraInfo info=new Camera.CameraInfo();
      int i=0;
      for(;i<Camera.getNumberOfCameras();i++){
        Camera.getCameraInfo(i,info);if(info.facing==Camera.CameraInfo.CAMERA_FACING_BACK)break;
      }
      camera=Camera.open(i);
      camera.setDisplayOrientation((info.orientation+360-host.getWindowManager().getDefaultDisplay().getRotation()*90)%360);
      Camera.Parameters p=camera.getParameters();
      if(p.getSupportedFocusModes().contains("continuous-picture"))p.setFocusMode("continuous-picture");
      camera.setParameters(p);
      Camera.Size size=p.getPreviewSize();
      camera.setPreviewDisplay(holder);
      camera.setPreviewCallback((bytes,device)->{
        if(bytes==null||!decoding.compareAndSet(false,true))return;
        byte[] frame=Arrays.copyOf(bytes,size.width*size.height);
        host.worker.execute(()->{
          String code=read(frame,size.width,size.height);
          host.runOnUiThread(()->{
            decoding.set(false);
            if(code==null||camera!=device||!host.logged||!host.screen.equals("Pindai"))return;
            close();host.safe(()->{
              host.pos();
              long id=host.store.number("SELECT coalesce(max(id),0) FROM products WHERE sku=?",code);
              if(id>0)host.addItem(id);else host.error("Barcode belum terdaftar · "+code);
            });
          });
        });
      });
      camera.startPreview();
    }catch(Exception e){close();host.error("Kamera tidak tersedia. Ketik SKU di kasir.");}
  }
  static String read(byte[] data,int width,int height){
    try{
      PlanarYUVLuminanceSource y=new PlanarYUVLuminanceSource(data,width,height,0,0,width,height,false);
      return new MultiFormatReader().decode(new BinaryBitmap(new HybridBinarizer(y))).getText();
    }catch(Exception e){return null;}
  }
  void close(){if(camera!=null){camera.setPreviewCallback(null);camera.release();camera=null;}}
  public void surfaceDestroyed(SurfaceHolder h){close();}
  public void surfaceChanged(SurfaceHolder h,int format,int w,int height){}
}
