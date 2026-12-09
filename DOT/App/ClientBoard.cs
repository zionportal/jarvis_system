using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

internal sealed class PortfolioProject {
    public string condition {get;set;}
    public string symbol {get;set;}
    public string degrees {get;set;}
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
        radarRefresh.Tick+=delegate { LoadThumbnail(); };
    }
    public void Present(PortfolioView next) {
        bool moving=next.action=="open" && view!=null && !Inside && next.selected>=0 && next.selected<tiles.Length;
        urgentFolder=moving && view.action=="priority" && view.selected==next.selected;
        origin=moving?Mid(tiles[next.selected]):Center;
        view=next;
        LoadThumbnail();
        radarOnly=false; details.Padding=new Padding(12); details.AutoScroll=true;
        details.Visible=false;
        while(details.Controls.Count>0) details.Controls[0].Dispose();
        if(TopicBoard && Inside) PrepareDetail(next.player ?? next.projects[next.selected]);
        tiles=new Rectangle[TopicBoard && Inside?0:Inside?view.projects[view.selected].items.Length:view.projects.Length];
        clock.Restart(); timer.Start(); Frame();
    }
    bool radarOnly;
    bool Outlook { get { return Weather && Inside && view.projects[view.selected].name=="Three-day outlook"; } }
    Rectangle OutlookSource { get { return new Rectangle(hub.Left+14,hub.Bottom-34,hub.Width-110,30); } }
    readonly Font degrees=new Font("Segoe UI",18,FontStyle.Bold);
    void PaintOutlook(Graphics g){
        var topic=view.projects[view.selected];
        using(var shape=WorkbenchCard.Rounded(hub,24))
        using(var glass=new LinearGradientBrush(hub,Color.FromArgb(248,252,253),Color.FromArgb(214,234,239),55f))
            g.FillPath(glass,shape);
        WeatherIcon(g,new Rectangle(hub.X+6,hub.Y+6,22,22),topic.name);
        TextRenderer.DrawText(g,topic.name,title,new Rectangle(hub.X+42,hub.Y+10,hub.Width-58,26),Ink);
        int count=topic.items.Length, width=(hub.Width-28)/Math.Max(1,count);
        for(int i=0;i<count;i++){
            var row=topic.items[i];if(row==null || row.Length<2)continue;
            var cell=new Rectangle(hub.X+14+i*width,hub.Y+48,width-6,104);
            using(var shape=WorkbenchCard.Rounded(cell,13))g.FillPath(Brushes.WhiteSmoke,shape);
            TextRenderer.DrawText(g,row[0],title,new Rectangle(cell.X,cell.Y+5,cell.Width,22),Ink,Centered);
            var match=System.Text.RegularExpressions.Regex.Match(row[1],@"^High (-?\d+) F, low (-?\d+) F, (\d+)% chance of precipitation$");
            if(match.Success){
                TextRenderer.DrawText(g,match.Groups[1].Value+"°F",degrees,new Rectangle(cell.X,cell.Y+26,cell.Width,35),Ink,Centered);
                TextRenderer.DrawText(g,"Low "+match.Groups[2].Value+"°F",caption,new Rectangle(cell.X,cell.Y+61,cell.Width,18),Ink,Centered);
                TextRenderer.DrawText(g,match.Groups[3].Value+"% precip.",caption,new Rectangle(cell.X,cell.Y+81,cell.Width,18),Color.Teal,Centered);
            }else TextRenderer.DrawText(g,row[1],caption,new Rectangle(cell.X+4,cell.Y+29,cell.Width-8,71),Ink,Centered|TextFormatFlags.WordBreak);
        }
        TextRenderer.DrawText(g,topic.source+" ↗",caption,OutlookSource,Color.Teal,TextFormatFlags.Left|TextFormatFlags.VerticalCenter);
        TextRenderer.DrawText(g,"‹ Weather",caption,new Rectangle(hub.Right-90,hub.Bottom-34,76,30),Ink,Centered);
    }
    readonly Timer radarRefresh=new Timer {Interval=300000};
    PictureBox thumbnail;
    bool thumbnailFailed;
    void StopThumbnail(){
        radarRefresh.Stop();
        var old=thumbnail;thumbnail=null;
        if(old==null)return;
        old.CancelAsync();
        var img=old.Image;old.Image=null;old.Dispose();
        if(img!=null)img.Dispose();
    }
    static readonly Bitmap racineReference=LoadRacineReference();
    static Bitmap LoadRacineReference(){
        using(var stream=typeof(ClientBoardForm).Assembly.GetManifestResourceStream("racine-radar-reference.png"))
        using(var image=Image.FromStream(stream))return new Bitmap(image);
    }
    void LoadThumbnail(){
        StopThumbnail();
        if(!Weather || Inside)return;
        foreach(var topic in view.projects){
            if(topic.name=="Local radar map" && topic.preview=="Racine, Wisconsin" && String.IsNullOrEmpty(topic.photo))
                topic.photo="https://radar.weather.gov/ridge/standard/KMKX_0.gif";
            if(topic.photo==null || !System.Text.RegularExpressions.Regex.IsMatch(topic.photo,
                @"^https://radar\.weather\.gov/ridge/standard/[A-Z0-9]{4}_0\.gif\z"))continue;
            var loader=new PictureBox {InitialImage=null,ErrorImage=null};
            thumbnail=loader;thumbnailFailed=false;
            loader.LoadCompleted+=delegate(object sender,System.ComponentModel.AsyncCompletedEventArgs e){
                if(loader!=thumbnail || IsDisposed)return;
                thumbnailFailed=e.Cancelled || e.Error!=null;
                Invalidate();radarRefresh.Start();
            };
            System.Net.ServicePointManager.SecurityProtocol |= System.Net.SecurityProtocolType.Tls12;
            loader.LoadAsync(topic.photo+"?t="+DateTime.UtcNow.Ticks);
            break;
        }
    }
    static void WeatherIcon(Graphics g,Rectangle tile,string name){
        var saved=g.Save();g.TranslateTransform(tile.X+9,tile.Y+7);
        using(var pen=new Pen(Color.FromArgb(29,109,130),1.8f)){
            pen.StartCap=pen.EndCap=LineCap.Round;
            if(name=="Today"){
                g.DrawEllipse(pen,7,2,6,13);g.DrawEllipse(pen,6,12,8,8);
                g.DrawLine(Pens.Coral,10,6,10,16);g.FillEllipse(Brushes.Coral,8,14,4,4);
            }else if(name=="Daylight"){
                g.DrawArc(pen,5,8,12,12,180,180);g.DrawLine(pen,1,15,21,15);
                g.DrawLine(pen,11,2,11,5);g.DrawLine(pen,3,6,5,8);g.DrawLine(pen,19,6,17,8);
            }else if(name=="Next six hours"){
                g.DrawEllipse(pen,2,2,18,18);g.DrawLines(pen,new[]{new Point(11,5),new Point(11,11),new Point(15,13)});
            }else if(name=="Three-day outlook"){
                g.DrawRectangle(pen,2,5,18,15);g.DrawLine(pen,2,10,20,10);
                g.DrawLine(pen,7,2,7,7);g.DrawLine(pen,15,2,15,7);
                for(int x=5;x<18;x+=5)g.FillRectangle(Brushes.Teal,x,13,2,3);
            }else{
                g.DrawEllipse(pen,2,2,18,18);g.DrawEllipse(pen,6,6,10,10);g.DrawLine(pen,11,11,18,4);
            }
        }
        g.Restore(saved);
    }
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
        int w=Math.Min(Weather?224:198,Width/5-8), h=Math.Min(Weather?138:108,Height/6);
        hub=Inside?Box(Mix(origin,Center,Ease(ms/460)),w,h):Box(Center,110,110);
        if(Outlook)hub=Box(Mix(origin,Center,Ease(ms/460)),Math.Min(Width-24,480),194);
        else if(TopicBoard && Inside) hub=Box(Mix(origin,new Point(Center.X,details.Top-52),Ease(ms/460)),w,90);
        lid=Inside?Ease((ms-460)/320):0;
        var clip=new Region(); clip.MakeEmpty();
        if(TopicBoard && Inside && !Outlook && ms>=460){clip.Union(details.Bounds);details.Visible=true;}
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
            bool pill=Weather && !Inside && IsWeatherPill(view.projects[i].name);
            bool inlineToday=pill && view.projects[i].name=="Today" && !String.IsNullOrEmpty(view.projects[i].condition);
            bool daylight=pill && view.projects[i].name=="Daylight";
            int tileWidth=daylight?Math.Min(Width-16,Math.Max(w,TextRenderer.MeasureText(view.projects[i].preview,caption).Width+52)):w;
            tiles[i]=Box(point,tileWidth,pill?Math.Min(h,inlineToday || daylight?48:68):h);
            if(Inside || TopicBoard) {using(var shape=WorkbenchCard.Rounded(tiles[i],pill?tiles[i].Height/2:14))clip.Union(shape);}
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
    static bool IsWeatherPill(string name){return name=="Today" || name=="Daylight";}
    protected override void OnPaint(PaintEventArgs e) {
        if(view==null || radarOnly)return;
        var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;
        if(Outlook){PaintOutlook(g);return;}
        for(int i=0;i<tiles.Length;i++){
            var r=tiles[i];if(r.IsEmpty)continue;
            if(TopicBoard) {
                var topic=view.projects[i];
                bool pill=Weather && IsWeatherPill(topic.name);
                using(var path=WorkbenchCard.Rounded(r,pill?r.Height/2:14))
                using(var fill=new LinearGradientBrush(r,Color.White,(Gaming || Weather)?Color.FromArgb(206,229,247):Color.FromArgb(250,232,216),60f))g.FillPath(fill,path);
                int inset=Weather?35:10;
                if(Weather && topic.name=="Today" && !String.IsNullOrEmpty(topic.condition)){
                    using(var iconFont=new Font("Segoe UI Symbol",20)){
                        TextRenderer.DrawText(g,topic.symbol,iconFont,new Rectangle(r.X+12,r.Y,44,r.Height),Color.Teal,Centered);
                    }
                    var flags=TextFormatFlags.VerticalCenter|TextFormatFlags.SingleLine|TextFormatFlags.NoPadding;
                    int x=r.X+57;
                    int width=TextRenderer.MeasureText(g,topic.degrees,degrees,Size.Empty,flags).Width;
                    TextRenderer.DrawText(g,topic.degrees,degrees,new Rectangle(x,r.Y,width,r.Height),Ink,flags);
                    x+=width+8;
                    TextRenderer.DrawText(g,topic.condition,title,new Rectangle(x,r.Y,Math.Max(0,r.Right-x-12),r.Height),Ink,flags|TextFormatFlags.EndEllipsis);
                    continue;
                }
                if(Weather && topic.name=="Daylight"){
                    WeatherIcon(g,new Rectangle(r.X+3,r.Y+(r.Height-32)/2,32,32),topic.name);
                    TextRenderer.DrawText(g,topic.preview,caption,new Rectangle(r.X+39,r.Y,r.Width-49,r.Height),Ink,
                        TextFormatFlags.SingleLine|TextFormatFlags.VerticalCenter|TextFormatFlags.NoPadding);
                    continue;
                }
                if(Weather)WeatherIcon(g,r,topic.name);
                TextRenderer.DrawText(g,topic.name,title,new Rectangle(r.X+inset,r.Y+8,r.Width-inset-10,24),Ink);
                if(pill){
                    TextRenderer.DrawText(g,topic.preview,caption,new Rectangle(r.X+18,r.Y+30,r.Width-36,r.Height-32),Ink,Centered|TextFormatFlags.WordBreak);
                    continue;
                }
                var body=new Rectangle(r.X+12,r.Y+34,r.Width-24,r.Height-58);
                string preview=topic.preview;
                if(Weather && (topic.name=="Three-day outlook" || topic.name=="Next six hours") && topic.items!=null && topic.items.Length>0){
                    int rows=Math.Min(3,topic.items.Length);
                    for(int j=0;j<rows;j++){
                        var rowData=topic.items[j];
                        if(rowData==null || rowData.Length<2)continue;
                        string value=rowData[1].Split(',')[0];
                        if(topic.name=="Three-day outlook" && rowData[1].Contains(", low "))
                            value=String.Join(",",rowData[1].Split(','),0,2);
                        var line=new Rectangle(body.X,body.Y+j*body.Height/rows,body.Width,body.Height/rows);
                        TextRenderer.DrawText(g,rowData[0],caption,line,Ink,TextFormatFlags.Left|TextFormatFlags.VerticalCenter);
                        TextRenderer.DrawText(g,value,caption,line,Ink,TextFormatFlags.Right|TextFormatFlags.VerticalCenter);
                    }
                    preview="";
                }
                if(Weather && topic.name=="Local radar map"){
                    var img=thumbnail!=null && !thumbnailFailed ? thumbnail.Image : null;
                    if(img==null && topic.preview=="Racine, Wisconsin"){
                        img=racineReference;
                        preview=thumbnailFailed?"Saved radar frame":"Saved frame · updating";
                    }
                    if(img!=null){
                        int w=Math.Min(body.Width/2,Math.Max(1,body.Height)*img.Width/img.Height);
                        g.DrawImage(img,new Rectangle(body.X,body.Y,w,Math.Max(1,w*img.Height/img.Width)));
                        body.X+=w+6;body.Width-=w+6;
                    }else preview=(thumbnail!=null && !thumbnailFailed?"Loading radar":"Radar unavailable")+" · "+preview;
                }
                TextRenderer.DrawText(g,preview,caption,body,Ink,TextFormatFlags.WordBreak|TextFormatFlags.EndEllipsis|TextFormatFlags.NoPrefix);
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
        if(Weather && !Inside){
            using(var shape=WorkbenchCard.Rounded(hub,29))
            using(var glass=new LinearGradientBrush(hub,Color.FromArgb(35,65,82),Color.FromArgb(14,34,48),75f))
                g.FillPath(glass,shape);
            var jewel=new Rectangle(hub.X+(hub.Width-56)/2,hub.Y+7,56,56);
            g.DrawImage(weatherOrb,jewel,96,0,96,96,GraphicsUnit.Pixel);
            TextRenderer.DrawText(g,view.label,title,new Rectangle(hub.X+4,hub.Y+63,hub.Width-8,22),Color.White,Centered|TextFormatFlags.EndEllipsis);
            TextRenderer.DrawText(g,"Weather",caption,new Rectangle(hub.X+4,hub.Y+84,hub.Width-8,20),Color.LightBlue,Centered);
            return;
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
    static readonly Bitmap weatherOrb=LoadWeatherOrb();
    static Bitmap LoadWeatherOrb(){
        using(var stream=typeof(ClientBoardForm).Assembly.GetManifestResourceStream("orb-states.png"))
        using(var image=new Bitmap(stream))return new Bitmap(image);
    }
    protected override void OnMouseClick(MouseEventArgs e) {
        if(e.Button!=MouseButtons.Left || view==null)return;
        if(Outlook && OutlookSource.Contains(e.Location)){
            Uri link;
            if(Uri.TryCreate(view.projects[view.selected].url,UriKind.Absolute,out link) && link.Scheme=="https")
                System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(link.AbsoluteUri){UseShellExecute=true});
            return;
        }
        if(Outlook && !(e.X>=hub.Right-90 && e.Y>=hub.Bottom-34 && hub.Contains(e.Location)))return;
        if(Inside && hub.Contains(e.Location) && view.player!=null){
            selected(view.selected);Present(new PortfolioView {kind=view.kind,label=view.label,action="open",selected=view.selected,projects=view.projects});return;
        }
        if(Inside && hub.Contains(e.Location)){if(TopicBoard)selected(-1);Present(new PortfolioView {kind=view.kind,label=view.label,action="back",selected=-1,projects=view.projects});return;}
        if(Inside || hub.Contains(e.Location))return;
        for(int i=0;i<tiles.Length;i++)if(tiles[i].Contains(e.Location)){
            selected(i);Present(new PortfolioView {kind=view.kind,label=view.label,action="open",selected=i,projects=view.projects});return;
        }
    }
    protected override void Dispose(bool disposing){if(disposing){StopThumbnail();radarRefresh.Dispose();timer.Dispose();degrees.Dispose();title.Dispose();caption.Dispose();initials.Dispose();}base.Dispose(disposing);}
}
