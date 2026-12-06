using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Windows.Forms;

internal static class Updates {
    const string Root = "http://Jupiter:48761/";
    internal static readonly Version Current = Assembly.GetExecutingAssembly().GetName().Version;
    static readonly HttpClient Client = new HttpClient(new HttpClientHandler { UseProxy = false }) {
        BaseAddress = new Uri(Root), Timeout = TimeSpan.FromSeconds(20), MaxResponseContentBufferSize = 16000000
    };

    internal static string FailureMessage(Exception error) {
        for (Exception cause=error; cause!=null; cause=cause.InnerException) {
            int code=cause.HResult & 0xffff;
            if (code==225 || code==226)
                return "Windows security blocked this update. Leave it quarantined and check Protection history.";
        }
        return error.Message;
    }

    internal static async Task<Version> Latest() {
        return Version.Parse((await Client.GetStringAsync("version.txt")).Trim());
    }

    internal static async Task Start(Action<int> progress, Action verifying) {
        byte[] signature = await Client.GetByteArrayAsync("Ava.sig");
        byte[] bytes;
        using (var timeout = new System.Threading.CancellationTokenSource(TimeSpan.FromSeconds(20)))
        using (var response = await Client.GetAsync("Ava.exe", HttpCompletionOption.ResponseHeadersRead, timeout.Token)) {
            response.EnsureSuccessStatusCode();
            long total = response.Content.Headers.ContentLength.GetValueOrDefault();
            using (var input = await response.Content.ReadAsStreamAsync())
            using (var output = new MemoryStream()) {
                var buffer = new byte[8192];
                int count;
                while ((count = await input.ReadAsync(buffer, 0, buffer.Length, timeout.Token)) > 0) {
                    if (output.Length + count > Client.MaxResponseContentBufferSize)
                        throw new InvalidDataException("Update exceeds download limit.");
                    output.Write(buffer, 0, count);
                    progress(total > 0 ? (int)Math.Min(99, output.Length * 100 / total) : -1);
                }
                if (total > 0 && output.Length != total)
                    throw new InvalidDataException("Incomplete update download.");
                bytes = output.ToArray();
            }
        }
        verifying();
        using (var rsa = new RSACryptoServiceProvider()) {
            rsa.FromXmlString(ReleaseKey.Public);
            if (!rsa.VerifyData(bytes, "SHA256", signature))
                throw new InvalidDataException("Update signature could not be verified. Check again later.");
        }
        string target = Application.ExecutablePath;
        string stage = Path.Combine(Path.GetDirectoryName(target), "update-" + Guid.NewGuid() + ".exe");
        try {
            File.WriteAllBytes(stage, bytes);
            if (AssemblyName.GetAssemblyName(stage).Version <= Current)
                throw new InvalidDataException("This release is already installed.");
            Process.Start(stage, "--apply " + Process.GetCurrentProcess().Id + " \"" + target + "\"");
        } catch {
            try { File.Delete(stage); }
            catch (IOException) {}
            catch (UnauthorizedAccessException) {}
            throw;
        }
    }

    internal static void Apply(string pid, string target) {
        string self=Path.GetFullPath(Application.ExecutablePath);
        string expected=Path.Combine(Path.GetDirectoryName(self),"Ava.exe");
        if (!String.Equals(Path.GetFullPath(target),expected,StringComparison.OrdinalIgnoreCase) ||
            !System.Text.RegularExpressions.Regex.IsMatch(Path.GetFileName(self),@"^update-[a-f0-9-]{36}\.exe$"))
            throw new InvalidDataException("Invalid update handoff.");
        try {
            using (var parent = Process.GetProcessById(int.Parse(pid))) {
                if (!parent.WaitForExit(15000)) throw new IOException("Ava is still running.");
            }
        } catch (ArgumentException) { /* Parent has already exited. */ }
        string temp = target + "." + Guid.NewGuid() + ".tmp";
        string backup = temp + ".bak";
        try {
            File.Copy(Application.ExecutablePath, temp);
            File.Replace(temp, target, backup);
            try { Process.Start(target, "--cleanup \"" + Application.ExecutablePath + "\""); }
            catch { File.Replace(backup,target,null); Process.Start(target); throw; }
            File.Delete(backup);
        } finally { if (File.Exists(temp)) File.Delete(temp); }
    }
}
