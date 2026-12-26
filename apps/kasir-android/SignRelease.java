import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.nio.file.*;
import java.security.*;
import java.security.cert.X509Certificate;
import java.util.*;

// Run locally with JDK 21 and Google's apksig. Never send signing credentials to CI.
class SignRelease {
  static final String CERT="84a5491f0b88c5fadde33a66fc83e7939a80393ad18a138ba6a504a2b06065bc";
  static void verify(X509Certificate cert)throws Exception{
    String fingerprint=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(cert.getEncoded()));
    if(!fingerprint.equals(CERT))throw new SecurityException("Unexpected signing identity");
  }
  public static void main(String[] args)throws Exception{
    if(args.length!=3)throw new IllegalArgumentException("private folder, input APK, output APK");
    Path folder=Path.of(args[0]),in=Path.of(args[1]),out=Path.of(args[2]);
    if(Files.exists(out))throw new IllegalStateException("Output exists");
    char[] password=Files.readString(folder.resolve("local-pass")).trim().toCharArray();
    KeyStore store=KeyStore.getInstance("PKCS12");
    try(var stream=Files.newInputStream(folder.resolve("kasir.p12"))){store.load(stream,password);}
    X509Certificate cert=(X509Certificate)store.getCertificate("bizni");
    verify(cert);
    var signer=new ApkSigner.SignerConfig.Builder("bizni",(PrivateKey)store.getKey("bizni",password),List.of(cert)).build();
    Arrays.fill(password,'\0');
    new ApkSigner.Builder(List.of(signer)).setMinSdkVersion(26)
      .setV1SigningEnabled(false).setV2SigningEnabled(true).setV3SigningEnabled(true).setV4SigningEnabled(false)
      .setInputApk(in.toFile()).setOutputApk(out.toFile()).build().sign();
    var result=new ApkVerifier.Builder(out.toFile()).setMinCheckedPlatformVersion(26).build().verify();
    if(!result.isVerified()||!result.isVerifiedUsingV2Scheme()||!result.isVerifiedUsingV3Scheme()||result.getSignerCertificates().size()!=1)
      throw new SecurityException(result.getErrors().toString());
    verify(result.getSignerCertificates().get(0));
    System.out.println("APK v2/v3 signature verified. Certificate SHA256 "+CERT);
  }
}
