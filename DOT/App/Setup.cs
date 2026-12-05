using System;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

class Setup {
    [STAThread] static int Main(string[] args) {
        bool check = args.Length == 2 && args[0] == "--test-extract";
        try {
            string folder = check ? args[1] : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"DOT");
            Directory.CreateDirectory(folder);
            string target = Path.Combine(folder,"Ava.exe");
            string temp = Path.Combine(folder,Guid.NewGuid()+".tmp");
            try {
                using(var source = Assembly.GetExecutingAssembly().GetManifestResourceStream("Ava.exe"))
                using(var file = File.Create(temp)) source.CopyTo(file);
                if(File.Exists(target)) File.Replace(temp,target,null); else File.Move(temp,target);
            } finally { if(File.Exists(temp)) File.Delete(temp); }
            if(check) return 0;
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            dynamic link = shell.CreateShortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"DOT Ava.lnk"));
            link.TargetPath=target; link.WorkingDirectory=folder; link.Save();
            System.Diagnostics.Process.Start(target);
            return 0;
        } catch(Exception e) {
            if(!check) MessageBox.Show(e.Message,"DOT installation");
            return 1;
        }
    }
}
