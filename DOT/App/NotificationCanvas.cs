using System;
using System.ComponentModel;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Windows.Forms;

internal sealed class NotificationCanvas : Form {
    [StructLayout(LayoutKind.Sequential, Pack=1)]
    struct Blend { public byte Operation, Flags, Alpha, Format; }
    [DllImport("user32.dll", SetLastError=true)]
    static extern bool UpdateLayeredWindow(IntPtr hwnd, IntPtr screen, ref Point position, ref Size size,
        IntPtr memory, ref Point source, uint key, ref Blend blend, uint flags);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr bitmap);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr item);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);

    public NotificationCanvas() {
        FormBorderStyle=FormBorderStyle.None; StartPosition=FormStartPosition.Manual;
        ShowInTaskbar=false; TopMost=true; AutoScaleMode=AutoScaleMode.None;
    }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get {
        var p=base.CreateParams;
        p.ExStyle |= 0x80000 | 0x20 | 0x8000000 | 0x80; // layered, mouse-transparent, no activation, tool window
        return p;
    }}
    internal static Bitmap PaintGlow(Size size,int depth) {
        var image=new Bitmap(size.Width,size.Height,PixelFormat.Format32bppPArgb);
        using(var g=Graphics.FromImage(image)) {
            int rings=Math.Min(depth,Math.Min(size.Width,size.Height)/2);
            for(int i=0;i<rings;i++) {
                double strength=1.0-(double)i/rings;
                using(var pen=new Pen(Color.FromArgb((int)(145*strength*strength),255,188,55)))
                    g.DrawRectangle(pen,i,i,size.Width-2*i-1,size.Height-2*i-1);
            }
        }
        return image;
    }
    internal void Present(Screen monitor) {
        if(Visible && Bounds==monitor.Bounds)return;
        Bounds=monitor.Bounds;
        int depth;
        using(var graphics=CreateGraphics()) depth=Math.Max(1,(int)Math.Round(graphics.DpiX/2));
        var size=monitor.Bounds.Size; var position=monitor.Bounds.Location; var source=Point.Empty;
        var blend=new Blend { Alpha=255,Format=1 };
        using(var image=PaintGlow(size,depth)) {
            IntPtr bitmap=image.GetHbitmap(Color.FromArgb(0)), dc=CreateCompatibleDC(IntPtr.Zero);
            IntPtr previous=SelectObject(dc,bitmap);
            try {
                if(!UpdateLayeredWindow(Handle,IntPtr.Zero,ref position,ref size,dc,ref source,0,ref blend,2))
                    throw new Win32Exception(Marshal.GetLastWin32Error());
            } finally { SelectObject(dc,previous); DeleteObject(bitmap); DeleteDC(dc); }
        }
        if(!Visible) Show();
    }
}
