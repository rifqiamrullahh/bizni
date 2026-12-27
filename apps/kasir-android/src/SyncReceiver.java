package id.bizni.kasir;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.UserManager;

/** Resume only an existing opt-in after credential storage becomes available. */
public final class SyncReceiver extends BroadcastReceiver {
  @Override public void onReceive(Context context, Intent event) {
    String action=event.getAction();
    if(!Intent.ACTION_BOOT_COMPLETED.equals(action)
       && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action))return;
    if(context.getSystemService(UserManager.class).isUserUnlocked()){
      AutoSync.start(context);DailyBackup.resume(context);
    }
  }
}
