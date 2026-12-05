using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

internal sealed class WorkbenchCard : Form {
    readonly bool project;
    string senderName, subject, excerpt, reason;
    internal void SetMessage(string sender,string title,string text,string why) {
        senderName=sender; subject=title; excerpt=text; reason=why; Text=title; AccessibleName=title; SetEnvelope(true);
    }
    internal string ArticleUrl;
    readonly Image thumbnail;
    readonly Action openRelated;
    readonly Action focused;
    static readonly Color Ink=Color.FromArgb(24,44,53), Muted=Color.FromArgb(74,99,105);
    readonly Rectangle action=new Rectangle(22,185,306,37);
    Rectangle close { get { return new Rectangle(ClientSize.Width-37,5,32,30); } }
    Point press, origin, iconLocation;
    readonly Timer flight=new Timer { Interval=15 };
    readonly System.Diagnostics.Stopwatch elapsed=new System.Diagnostics.Stopwatch();
    Point center;
    bool envelope, arriving, gathering;
    int delay;
    bool held, dragged;
    public WorkbenchCard(bool project, Action openRelated, Action focused) {
        this.project=project; this.openRelated=openRelated; this.focused=focused;
        Text=project ? "Advanced Injury Care Clinic" : "Kyle's sample email";
        FormBorderStyle=FormBorderStyle.None; StartPosition=FormStartPosition.Manual;
        ClientSize=new Size(350,240); DoubleBuffered=true; ShowInTaskbar=false; TopMost=true;
        BackColor=Color.FromArgb(246,250,251);
        Opacity=0.945;
        flight.Tick+=AdvanceFlight;
        MinimumSize=new Size(1,1);
        SetEnvelope(!project);
        using(var stream=typeof(WorkbenchCard).Assembly.GetManifestResourceStream("clinic.png"))
        using(var image=Image.FromStream(stream)) thumbnail=new Bitmap(image);
        AccessibleName=Text; KeyPreview=true;
        KeyDown+=delegate(object sender, KeyEventArgs e) { if(e.KeyCode==Keys.Escape) Dismiss(); else if(e.KeyCode==Keys.Enter) { if(envelope) ExpandEmail(); else if(senderName==null) openRelated(); } };
    }
    void SetEnvelope(bool small) {
        envelope=small;
        ClientSize=small ? new Size(334,82) : new Size(350,240);
        using(var outline=Rounded(ClientRectangle,small?16:20)) Region=new Region(outline);
        Invalidate();
    }
    internal void FlyIn(Rectangle canvas,Point start,Point? target=null,int delayMs=0) {
        if(project)return;
        flight.Stop();
        SetEnvelope(true);
        arriving=true; gathering=false; delay=delayMs;
        center=target ?? new Point(canvas.Left+canvas.Width/2,canvas.Top+canvas.Height/2);
        iconLocation=new Point(start.X-Width/2,start.Y-Height/2);
        Location=iconLocation;
        elapsed.Restart();
        flight.Start();
    }
    internal void GatherTo(Point target) {
        flight.Stop(); iconLocation=Location; center=target;
        arriving=false; gathering=true; delay=0;
        elapsed.Restart(); flight.Start();
    }
    internal void FocusEmail() {
        if(arriving) {
            flight.Stop();
            Location=new Point(center.X-Width/2,center.Y-Height/2);
            arriving=false;
        }
        Activate();
        ExpandEmail();
    }
    internal void ExpandEmail() {
        if(project || !envelope || flight.Enabled)return;
        arriving=false; gathering=false; delay=0;
        iconLocation=Location;
        var area=Screen.FromRectangle(Bounds).WorkingArea;
        center=new Point(area.Left+area.Width/2,area.Top+area.Height/2);
        focused();
        elapsed.Restart();
        flight.Start();
    }
    void AdvanceFlight(object sender, EventArgs e) {
        double t=Math.Max(0,Math.Min(1,(elapsed.Elapsed.TotalMilliseconds-delay)/(arriving?760:320)));
        double ease=t*t*(3-2*t);
        if(t<1) {
            Location=new Point(iconLocation.X+(int)Math.Round((center.X-Width/2-iconLocation.X)*ease),
                               iconLocation.Y+(int)Math.Round((center.Y-Height/2-iconLocation.Y)*ease-(arriving?36*Math.Sin(Math.PI*t):0)));
            return;
        }
        flight.Stop();
        if(gathering) { gathering=false; Hide(); return; }
        if(!arriving) SetEnvelope(false);
        arriving=false;
        Location=new Point(center.X-Width/2,center.Y-Height/2);
    }
    void Dismiss() {
        if(flight.Enabled) { flight.Stop(); Location=iconLocation; return; }
        if(project || envelope) { Hide(); return; }
        SetEnvelope(true);
        Location=iconLocation;
    }
    internal static GraphicsPath Rounded(Rectangle r,int radius) {
        int d=2*radius;
        var path=new GraphicsPath();
        path.AddArc(r.Left,r.Top,d,d,180,90);
        path.AddArc(r.Right-d,r.Top,d,d,270,90);
        path.AddArc(r.Right-d,r.Bottom-d,d,d,0,90);
        path.AddArc(r.Left,r.Bottom-d,d,d,90,90);
        path.CloseFigure();
        return path;
    }
    void Label(Graphics g,string text,float size,FontStyle style,Color color,int x,int y,int w,int h) {
        using(var font=new Font("Segoe UI",size,style))
            TextRenderer.DrawText(g,text,font,new Rectangle(x,y,w,h),color,TextFormatFlags.WordBreak|TextFormatFlags.NoPadding);
    }
    protected override void OnPaint(PaintEventArgs e) {
        var g=e.Graphics; g.SmoothingMode=SmoothingMode.AntiAlias;
        Color accent=Color.FromArgb(24,111,111);
        using(var surface=Rounded(ClientRectangle,20))
        using(var wash=new LinearGradientBrush(ClientRectangle,Color.FromArgb(255,253,252),Color.FromArgb(232,244,248),55f))
            g.FillPath(wash,surface);
        if(!string.IsNullOrEmpty(reason)) {
            using(var outline=Rounded(new Rectangle(2,2,Width-5,Height-5),18))
            using(var red=new Pen(Color.FromArgb(193,52,54),3)) g.DrawPath(red,outline);
        }
        var x=close;
        using(var pen=new Pen(Muted,1.6f)) {
            int cx=x.Left+x.Width/2, cy=x.Top+x.Height/2;
            g.DrawLine(pen,cx-4,cy-4,cx+4,cy+4);
            g.DrawLine(pen,cx+4,cy-4,cx-4,cy+4);
        }
        if(ArticleUrl!=null) {
            int w=Width-58;
            Label(g,senderName,envelope?11:14,FontStyle.Bold,Ink,18,10,w,envelope?40:78);
            Label(g,subject,9,FontStyle.Regular,Muted,18,envelope?54:90,w,22);
            if(!envelope) {
                Label(g,excerpt,10,FontStyle.Regular,Ink,20,116,w,64);
                Label(g,"Open article  ›",10,FontStyle.Bold,accent,22,190,w,30);
            }
            return;
        }
        if(envelope) {
            Color coral=Color.FromArgb(227,99,72);
            using(var halo=new SolidBrush(Color.FromArgb(251,233,224))) g.FillEllipse(halo,14,17,44,44);
            using(var line=new Pen(coral,1.7f))
            using(var frame=Rounded(new Rectangle(22,30,28,20),4)) {
                line.LineJoin=LineJoin.Round;
                g.DrawPath(line,frame);
                g.DrawLines(line,new Point[]{new Point(23,31),new Point(36,40),new Point(49,31)});
            }
            Label(g,senderName??"Kyle Konet",15,FontStyle.Bold,Ink,70,12,224,29);
            Label(g,subject??"Homepage update",10,FontStyle.Regular,Muted,70,45,244,30);
            return;
        }
        if(senderName!=null) {
            Label(g,senderName,13,FontStyle.Bold,Ink,20,20,270,32);
            Label(g,subject,11,FontStyle.Bold,Ink,20,56,310,42);
            Label(g,excerpt,10,FontStyle.Regular,Muted,20,103,310,64);
            if(!string.IsNullOrEmpty(reason)) Label(g,"Why now: "+reason,10,FontStyle.Bold,Color.Firebrick,20,172,310,60);
            return;
        }
        using(var glow=new SolidBrush(Color.FromArgb(212,241,241))) g.FillEllipse(glow,20,14,19,19);
        using(var dot=new SolidBrush(accent)) g.FillEllipse(dot,26,20,7,7);
        Label(g,project?"PROJECT PREVIEW":"SAMPLE EMAIL",8,FontStyle.Bold,accent,47,17,220,18);

        Label(g,project?"Advanced Injury Care Clinic":"Homepage update",16,FontStyle.Bold,Ink,22,44,309,33);
        if(project) {
            g.DrawImage(thumbnail,new Rectangle(22,88,126,84));
            Label(g,"Clinic homepage",11,FontStyle.Bold,Ink,160,94,165,29);
            Label(g,"Preview from the saved project build",9,FontStyle.Regular,Muted,160,124,163,48);
        } else {
            Label(g,"Kyle Konet",10,FontStyle.Bold,Muted,22,85,245,22);
            Label(g,"Can you check whether the homepage update for Advanced Injury Care Clinic is live?",11,FontStyle.Regular,Ink,22,114,302,65);
        }
        using(var button=Rounded(action,13))
        using(var tint=new SolidBrush(Color.FromArgb(217,237,238))) g.FillPath(tint,button);
        Label(g,project?"Back to Kyle’s email":"View clinic project",10,FontStyle.Bold,accent,34,193,255,25);
        Label(g,project?"‹":"›",15,FontStyle.Bold,accent,303,188,20,30);
    }
    protected override void OnMouseDown(MouseEventArgs e) {
        base.OnMouseDown(e); if(e.Button!=MouseButtons.Left || flight.Enabled)return;
        press=Cursor.Position; origin=Location; held=true; dragged=false; Capture=true; focused();
    }
    protected override void OnMouseMove(MouseEventArgs e) {
        base.OnMouseMove(e);
        Cursor=envelope||action.Contains(e.Location)||close.Contains(e.Location)?Cursors.Hand:Cursors.Default;
        if(!held)return;
        var now=Cursor.Position; int dx=now.X-press.X,dy=now.Y-press.Y;
        if(!dragged && Math.Abs(dx)+Math.Abs(dy)<5)return;
        dragged=true; var area=Screen.FromPoint(now).WorkingArea;
        Location=new Point(Math.Max(area.Left,Math.Min(area.Right-Width,origin.X+dx)),Math.Max(area.Top,Math.Min(area.Bottom-Height,origin.Y+dy)));
    }
    protected override void OnMouseCaptureChanged(EventArgs e) { base.OnMouseCaptureChanged(e); if(!Capture) held=false; }
    protected override void OnMouseUp(MouseEventArgs e) {
        base.OnMouseUp(e); if(!held)return; held=false; Capture=false;
        if(dragged)return;
        if(close.Contains(e.Location)) { flight.Stop(); Hide(); return; }
        if(envelope) { ExpandEmail(); return; }
        if(ArticleUrl!=null && action.Contains(e.Location)) {
            Uri uri;
            if(Uri.TryCreate(ArticleUrl,UriKind.Absolute,out uri) && (uri.Scheme=="https" || uri.Scheme=="http"))
                System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(uri.AbsoluteUri){UseShellExecute=true});
            return;
        }
        if(senderName==null && (action.Contains(e.Location)||(!project && e.Y>=43))) openRelated();
    }
    protected override void Dispose(bool disposing) { if(disposing) { flight.Dispose(); if(thumbnail!=null)thumbnail.Dispose(); } base.Dispose(disposing); }
}
