using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

internal sealed class PortfolioProject {
    public string photo {get;set;}
    public string preview {get;set;}
    public string source {get;set;}
    public string url {get;set;}
    public string name {get;set;}
    public string[][] items {get;set;}
}
internal sealed class PortfolioView {
    public PortfolioProject player {get;set;}
    public string label {get;set;}
    public string kind {get;set;}
    public string action {get;set;}
    public int selected {get;set;}
    public PortfolioProject[] projects {get;set;}
}
internal sealed class ClientBoardForm : Form {
    readonly Timer timer=new Timer {Interval=16};
    readonly System.Diagnostics.Stopwatch clock=new System.Diagnostics.Stopwatch();
    readonly Action<int> selected;
    internal Action<string> PlayerSelected;
    PortfolioView view;
    Rectangle[] tiles=new Rectangle[0];
    Rectangle hub;
    Point origin;
    double lid;
    bool urgentFolder;
    readonly Font initials=new Font("Segoe UI",22,FontStyle.Bold);
    static readonly TextFormatFlags Centered=TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter|TextFormatFlags.NoPrefix;

    readonly Font title=new Font("Segoe UI",11,FontStyle.Bold);
    readonly Font caption=new Font("Segoe UI",9);
    static readonly Color Ink=Color.FromArgb(27,51,68);
    readonly FlowLayoutPanel details=new FlowLayoutPanel();
    internal bool Sports { get {return view!=null && view.kind=="bengals";} }
    internal bool Gaming { get {return view!=null && view.kind=="sto";} }
    internal bool Weather { get {return view!=null && view.kind=="weather";} }
    bool TopicBoard { get {return Sports || Gaming || Weather;} }
    bool Inside { get { return view.action=="open"; } }
    Point Center { get { return new Point(Width/2,Height/2); } }

    public ClientBoardForm(Rectangle area,Action<int> onSelected) {
        selected=onSelected;
        FormBorderStyle=FormBorderStyle.None; StartPosition=FormStartPosition.Manual;
        Bounds=area; TopMost=true; ShowInTaskbar=false; DoubleBuffered=true;
        BackColor=Color.FromArgb(43,77,88);
        details.Visible=false; details.AutoScroll=true; details.WrapContents=false;
        details.FlowDirection=FlowDirection.TopDown; details.BackColor=Color.AliceBlue;
        details.Padding=new Padding(12); Controls.Add(details);
        timer.Tick+=delegate { Frame(); };
    }
    public void Present(PortfolioView next) {
        bool moving=next.action=="open" && view!=null && !Inside && next.selected>=0 && next.selected<tiles.Length;
        urgentFolder=moving && view.action=="priority" && view.selected==next.selected;
        origin=moving?Mid(tiles[next.selected]):Center;
        view=next;
        radarOnly=false; details.Padding=new Padding(12); details.AutoScroll=true;
        details.Visible=false;
        while(details.Controls.Count>0) details.Controls[0].Dispose();
        if(TopicBoard && Inside) PrepareDetail(next.player ?? next.projects[next.selected]);
        tiles=new Rectangle[TopicBoard && Inside?0:Inside?view.projects[view.selected].items.Length:view.projects.Length];
        clock.Restart(); timer.Start(); Frame();
    }
    bool radarOnly;
    void PrepareDetail(PortfolioProject topic) {
        int w=Math.Min(500,Width-32), h=Math.Min(340,Height/2);
        details.SetBounds((Width-w)/2,(Height-h)/2+54,w,h);
        bool radar=Weather && topic.photo!=null && System.Text.RegularExpressions.Regex.IsMatch(topic.photo,
            @"^https://radar\.weather\.gov/ridge/standard/[A-Z0-9]{4}_0\.gif\z");
        radarOnly=radar;
        if(radar){
            w=Math.Min(600,Math.Min(Width-32,(Height-32)*600/550));
            h=w*550/600;
            details.Padding=Padding.Empty; details.AutoScroll=false;
            details.SetBounds((Width-w)/2,(Height-h)/2,w,h);
        }
        if(radar || view.player!=null && topic.photo!=null && topic.photo.StartsWith("https://a.espncdn.com/")) {
            var picture=new PictureBox { Width=radar?w:180,Height=radar?h:132,SizeMode=PictureBoxSizeMode.Zoom,AccessibleName=topic.name };
            if(radar){
                picture.Margin=Padding.Empty;picture.Cursor=Cursors.Hand;
                picture.Click+=delegate {selected(-1);Present(new PortfolioView {kind=view.kind,label=view.label,action="back",selected=-1,projects=view.projects});};
            }
            details.Controls.Add(picture);
            var imageUrl=topic.photo;
            if(radar){
                imageUrl=imageUrl.Replace("_0.gif","_loop.gif");
                var refresh=new Timer { Interval=300000 };
                Action reload=delegate { picture.LoadAsync(imageUrl+"?t="+DateTime.UtcNow.Ticks); };
                refresh.Tick+=delegate {refresh.Stop();reload();};
                picture.LoadCompleted+=delegate {if(!picture.IsDisposed)refresh.Start();};
                picture.Disposed+=delegate {refresh.Dispose();};
            }
            picture.LoadCompleted+=delegate(object sender,System.ComponentModel.AsyncCompletedEventArgs e){
                if(picture.IsDisposed || e.Cancelled)return;
                picture.Visible=e.Error==null;
                if(radar && e.Error!=null && details.Controls.Count==1) AddDetail("Radar unavailable. Open NWS radar.",caption,topic.url);
                if(radar && e.Error==null && details.Controls.Count>1)details.Controls[1].Dispose();
            };
            System.Net.ServicePointManager.SecurityProtocol |= System.Net.SecurityProtocolType.Tls12;
            picture.LoadAsync(imageUrl);
            if(radar)return;
        }
        foreach(var item in topic.items) {
            long id;
            if(topic.name=="Roster" && item.Length==3 && long.TryParse(item[2],out id)){
                var link=new LinkLabel { Text=item[0],Font=title,AutoSize=true };
                string key=item[2];
                link.LinkClicked+=delegate { if(PlayerSelected!=null)PlayerSelected(key); };
                details.Controls.Add(link);AddDetail(item[1],caption,null);continue;
            }
            AddDetail(item[0],title,null);
            AddDetail(item[1],caption,item.Length>2?item[2]:null);
        }
        if(!String.IsNullOrEmpty(topic.url)) AddDetail("View source · "+topic.source,caption,topic.url);
    }
    void AddDetail(string text,Font font,string url) {
        Uri uri;
        Label label;
        if(Uri.TryCreate(url,UriKind.Absolute,out uri) && (uri.Scheme=="https" || uri.Scheme=="http")) {
            var link=new LinkLabel();
            link.LinkClicked+=delegate { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(uri.AbsoluteUri){UseShellExecute=true}); };
            label=link;
        } else label=new Label();
        label.Text=text; label.Font=font; label.ForeColor=Ink;
        label.MaximumSize=new Size(details.Width-62,0); label.AutoSize=true;
        label.Margin=new Padding(2,3,0,4);details.Controls.Add(label);
    }
    static Point Mid(Rectangle r) { return new Point(r.Left+r.Width/2,r.Top+r.Height/2); }
    static Rectangle Box(Point p,int w,int h) { return new Rectangle(p.X-w/2,p.Y-h/2,w,h); }
    static Point Mix(Point a,Point b,double t) { return new Point((int)(a.X+(b.X-a.X)*t),(int)(a.Y+(b.Y-a.Y)*t)); }
    static double Ease(double t) { t=Math.Max(0,Math.Min(1,t));return t*t*(3-2*t); }
    void Frame() {
        bool instant=view.action=="priority";
        double ms=instant?2000:clock.Elapsed.TotalMilliseconds;
        int w=Math.Min(198,Width/5-8), h=Math.Min(108,Height/6);
        hub=Inside?Box(Mix(origin,Center,Ease(ms/460)),w,h):Box(Center,110,110);
        if(TopicBoard && Inside) hub=Box(Mix(origin,new Point(Center.X,details.Top-52),Ease(ms/460)),w,90);
        lid=Inside?Ease((ms-460)/320):0;
        var clip=new Region(); clip.MakeEmpty();
        if(TopicBoard && Inside && ms>=460){clip.Union(details.Bounds);details.Visible=true;}
        if(Inside && !TopicBoard) IncludeFolder(clip,hub);
        else if(!radarOnly) using(var shape=WorkbenchCard.Rounded(hub,29))clip.Union(shape);
        for(int i=0;i<tiles.Length;i++){
            double angle=(-90+(i-(tiles.Length-1)/2.0)*Math.Min(360.0/tiles.Length,60))*Math.PI/180;
            double rx=Math.Min((Width-w-32)*.5,Math.Max(w*1.9,Width*.25));
            double ry=Math.Min((Height-h-32)*.48,Math.Max(h*1.8,Height*.24));
            var dest=new Point(Center.X+(int)(rx*Math.Cos(angle)),Center.Y+(int)(ry*Math.Sin(angle)));
            double t=Ease((ms-(Inside?780:0)-i*55)/480);
            if(t<=0){tiles[i]=Rectangle.Empty;continue;}
            var point=Mix(Center,dest,t);
            point.Y-=(int)(18*Math.Sin(Math.PI*t));
            tiles[i]=Box(point,w,h);
            if(Inside || TopicBoard) {using(var shape=WorkbenchCard.Rounded(tiles[i],14))clip.Union(shape);}
            else IncludeFolder(clip,tiles[i]);
        }
        var old=Region; Region=clip;if(old!=null)old.Dispose();
        Invalidate();if(ms>=1300+tiles.Length*55)timer.Stop();
    }
    static Rectangle Pocket(Rectangle r) {return new Rectangle(r.X,r.Y+12,r.Width,r.Height-12);}
    static Rectangle Tab(Rectangle r) {return new Rectangle(r.X+2,r.Y,r.Width/2,32);}
    static void IncludeFolder(Region region,Rectangle r) {
        using(var tab=WorkbenchCard.Rounded(Tab(r),8))region.Union(tab);
        using(var body=WorkbenchCard.Rounded(Pocket(r),12))region.Union(body);
    }
    void Folder(Graphics g,Rectangle r,string name,bool urgent,double opening) {
        var pocket=Pocket(r);
        using(var tab=WorkbenchCard.Rounded(Tab(r),8))
        using(var back=WorkbenchCard.Rounded(pocket,12))
        using(var shade=new SolidBrush(urgent?Color.Firebrick:Color.FromArgb(63,131,142))){
            g.FillPath(shade,tab);g.FillPath(shade,back);
        }
        var sheet=Rectangle.Inflate(pocket,-8,-5);
        using(var paper=WorkbenchCard.Rounded(sheet,7))g.FillPath(Brushes.AliceBlue,paper);
        var front=pocket;
        int drop=7+(int)(opening*17);
        front.Y+=drop;front.Height-=drop;
        using(var shape=WorkbenchCard.Rounded(front,12))
        using(var glass=new LinearGradientBrush(front,Color.FromArgb(238,251,252),Color.FromArgb(166,206,217),70f))
        using(var edge=new Pen(urgent?Color.Firebrick:Color.FromArgb(205,234,237),urgent?3:1)){
            g.FillPath(glass,shape);g.DrawPath(edge,shape);
        }
        var label=Rectangle.Inflate(front,-12,-4);
        TextRenderer.DrawText(g,name,title,label,Ink,Centered|TextFormatFlags.WordBreak|TextFormatFlags.EndEllipsis);
    }
    protected override void OnPaint(PaintEventArgs e) {
        if(view==null || radarOnly)return;
        var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;
        for(int i=0;i<tiles.Length;i++){
            var r=tiles[i];if(r.IsEmpty)continue;
            if(TopicBoard) {
                var topic=view.projects[i];
                using(var path=WorkbenchCard.Rounded(r,14))
                using(var fill=new LinearGradientBrush(r,Color.White,(Gaming || Weather)?Color.FromArgb(206,229,247):Color.FromArgb(250,232,216),60f))g.FillPath(fill,path);
                TextRenderer.DrawText(g,topic.name,title,new Rectangle(r.X+10,r.Y+8,r.Width-20,24),Ink);
                TextRenderer.DrawText(g,topic.preview,caption,new Rectangle(r.X+12,r.Y+34,r.Width-24,r.Height-58),Ink,TextFormatFlags.WordBreak|TextFormatFlags.EndEllipsis|TextFormatFlags.NoPrefix);
                TextRenderer.DrawText(g,topic.source,caption,new Rectangle(r.X+10,r.Bottom-22,r.Width-20,20),Color.SaddleBrown);
                continue;
            }
            if(!Inside){Folder(g,r,view.projects[i].name,view.action=="priority" && i==view.selected,0);continue;}
            var row=view.projects[view.selected].items[i];
            using(var path=WorkbenchCard.Rounded(r,14))
            using(var fill=new LinearGradientBrush(r,Color.White,Color.FromArgb(218,235,240),55f))g.FillPath(fill,path);
            TextRenderer.DrawText(g,row[0],caption,new Rectangle(r.X+12,r.Y+10,r.Width-24,22),Color.Teal);
            TextRenderer.DrawText(g,row[1],title,new Rectangle(r.X+12,r.Y+33,r.Width-24,r.Height-38),Ink,TextFormatFlags.WordBreak|TextFormatFlags.EndEllipsis|TextFormatFlags.NoPrefix);
        }
        if(TopicBoard){
            using(var path=WorkbenchCard.Rounded(hub,29))
            using(var fill=new LinearGradientBrush(hub,(Gaming || Weather)?Color.LightSteelBlue:Color.FromArgb(253,158,77),(Gaming || Weather)?Color.CadetBlue:Color.FromArgb(224,92,27),65f))g.FillPath(fill,path);
            TextRenderer.DrawText(g,Inside?(view.player??view.projects[view.selected]).name:Weather?view.label:Gaming?"Star Trek":"Cincinnati",title,new Rectangle(hub.X+4,hub.Y+12,hub.Width-8,38),Ink,Centered);
            TextRenderer.DrawText(g,Inside?(view.player!=null?"‹  Back to roster":Weather?"‹  Weather":Gaming?"‹  Mission log":"‹  Back to Bengals"):Weather?"Weather":Gaming?"Online":"Bengals",Inside?caption:title,new Rectangle(hub.X+4,hub.Y+48,hub.Width-8,30),Ink,Centered);
            return;
        }
        if(Inside){Folder(g,hub,view.projects[view.selected].name,urgentFolder,lid);return;}
        using(var orb=WorkbenchCard.Rounded(hub,29)){

            using(var glow=new PathGradientBrush(orb)){
                glow.CenterPoint=new PointF(hub.X+hub.Width*.38f,hub.Y+hub.Height*.29f);
                glow.CenterColor=Color.FromArgb(195,249,246);glow.SurroundColors=new[]{Color.FromArgb(49,126,145)};
                g.FillPath(glow,orb);
            }
        }
        TextRenderer.DrawText(g,"KK",initials,new Rectangle(hub.X,hub.Y+17,hub.Width,52),Ink,Centered);
        TextRenderer.DrawText(g,"Kyle Konet",caption,new Rectangle(hub.X,hub.Y+67,hub.Width,23),Ink,Centered);
    }
    protected override void OnMouseClick(MouseEventArgs e) {
        if(e.Button!=MouseButtons.Left || view==null)return;
        if(Inside && hub.Contains(e.Location) && view.player!=null){
            selected(view.selected);Present(new PortfolioView {kind=view.kind,label=view.label,action="open",selected=view.selected,projects=view.projects});return;
        }
        if(Inside && hub.Contains(e.Location)){if(TopicBoard)selected(-1);Present(new PortfolioView {kind=view.kind,label=view.label,action="back",selected=-1,projects=view.projects});return;}
        if(Inside || hub.Contains(e.Location))return;
        for(int i=0;i<tiles.Length;i++)if(tiles[i].Contains(e.Location)){
            selected(i);Present(new PortfolioView {kind=view.kind,label=view.label,action="open",selected=i,projects=view.projects});return;
        }
    }
    protected override void Dispose(bool disposing){if(disposing){timer.Dispose();title.Dispose();caption.Dispose();initials.Dispose();}base.Dispose(disposing);}
}
