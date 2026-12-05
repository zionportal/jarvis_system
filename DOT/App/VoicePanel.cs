using System;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static class VoiceLibraries {
    public static Assembly Resolve(object sender, ResolveEventArgs args) {
        string name = new AssemblyName(args.Name).Name;
        if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
        using (var source = typeof(VoiceLibraries).Assembly.GetManifestResourceStream(name + ".dll"))
        using (var data = new MemoryStream()) { source.CopyTo(data); return Assembly.Load(data.ToArray()); }
    }
}

internal static class VoicePanel {
    const string Origin = "https://jupiter:48762";
    public static Control Start(Control owner, Action<string> report) {
        var web = new WebView2 { Width=1, Height=1, Left=-4, TabStop=false };
        owner.Controls.Add(web);
        Initialize(web, report);
        return web;
    }
    public static void ToggleMute(Control control) {
        var web=(WebView2)control;
        if (web.CoreWebView2!=null) web.CoreWebView2.PostWebMessageAsString("mute");
    }
    public static void FocusCard(Control control,string id) {
        var web=(WebView2)control;
        if(web.CoreWebView2!=null) web.CoreWebView2.PostWebMessageAsString("focus:"+id);
    }
    static async void Initialize(WebView2 web, Action<string> report) {
            try {
                var root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"DOT","Voice");
                var folder = Path.Combine(root,"WebView2-1.0.2903.40");
                Directory.CreateDirectory(folder);
                string loader=Path.Combine(folder,"WebView2Loader.dll");
                if (!File.Exists(loader)) {
                    using (var source=typeof(VoicePanel).Assembly.GetManifestResourceStream("WebView2Loader.dll"))
                    using (var output=File.Create(loader)) source.CopyTo(output);
                }
                if (!initialized) { CoreWebView2Environment.SetLoaderDllFolderPath(folder); initialized=true; }
                var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(root,"profile"),new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required"));
                await web.EnsureCoreWebView2Async(env);
                string cert;
                using(var reader=new StreamReader(typeof(VoicePanel).Assembly.GetManifestResourceStream("voice-host.pem")))
                    cert=Normalize(reader.ReadToEnd());
                web.CoreWebView2.ServerCertificateErrorDetected += delegate(object sender, CoreWebView2ServerCertificateErrorDetectedEventArgs e) {
                    if (new Uri(e.RequestUri).GetLeftPart(UriPartial.Authority)==Origin &&
                        Normalize(e.ServerCertificate.ToPemEncoding())==cert &&
                        DateTime.UtcNow < e.ServerCertificate.ValidTo.ToUniversalTime())
                        e.Action=CoreWebView2ServerCertificateErrorAction.AlwaysAllow;
                };
                web.CoreWebView2.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e) {
                    e.Cancel=new Uri(e.Uri).GetLeftPart(UriPartial.Authority)!=Origin;
                };
                web.CoreWebView2.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled=true; };
                var cookies=web.CoreWebView2.CookieManager;
                using (var reader=new StreamReader(typeof(VoicePanel).Assembly.GetManifestResourceStream("personal-voice"))) {
                    var credential=cookies.CreateCookie("dot_device",reader.ReadToEnd(),"jupiter","/");
                    credential.IsSecure=true;
                    credential.IsHttpOnly=true;
                    credential.SameSite=CoreWebView2CookieSameSiteKind.Strict;
                    cookies.AddOrUpdateCookie(credential);
                }
                web.CoreWebView2.PermissionRequested += delegate(object sender, CoreWebView2PermissionRequestedEventArgs e) {
                    if (e.PermissionKind==CoreWebView2PermissionKind.Microphone && new Uri(e.Uri).GetLeftPart(UriPartial.Authority)==Origin)
                        e.State=CoreWebView2PermissionState.Allow;
                };
                web.CoreWebView2.WebMessageReceived += delegate(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
                    if (!web.IsDisposed && new Uri(e.Source).GetLeftPart(UriPartial.Authority)==Origin)
                        report(e.TryGetWebMessageAsString());
                };
                web.CoreWebView2.NavigationCompleted += delegate(object sender, CoreWebView2NavigationCompletedEventArgs e) {
                    if (!e.IsSuccess && !web.IsDisposed && e.WebErrorStatus!=CoreWebView2WebErrorStatus.OperationCanceled)
                        report("error:Voice service unavailable");
                };
                web.Source=new Uri(Origin + "/?talk&workbench");
            } catch(Exception) { if (!web.IsDisposed) report("error:Voice connection failed"); }
    }
    static bool initialized;
    static string Normalize(string pem) { return pem.Replace("\r","").Replace("\n","").Trim(); }
}
