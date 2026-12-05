using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

internal sealed class InboxTray : Form {
    readonly string[][] messages;
    readonly WorkbenchCard[] cards;
    readonly Rectangle area;
    readonly int columns, capacity, urgent;
    readonly bool news;
    bool open;
    int page;
    internal Action<int> Selected;
    readonly string[][] original;
    readonly Button toggle=new Button(), next=new Button(), close=new Button();

    internal InboxTray(string[][] rows,Rectangle screen) : this(rows,screen,false) {}
    internal InboxTray(string[][] rows,Rectangle screen,bool news) {
        this.news=news;
        area=screen; original=rows;
        messages=(string[][])rows.Clone();
        cards=new WorkbenchCard[rows.Length];
        urgent=news?-1:Array.FindIndex(messages,r=>!String.IsNullOrEmpty(r[3]));
        columns=Math.Max(1,Math.Min(rows.Length,(area.Width-16)/346));
        int tiers=Math.Max(1,Math.Min(2,(area.Height-135)/235));
        capacity=columns*tiers;
        if(urgent>=0) {
            int middle=(Math.Min(columns,rows.Length)-1)/2;
            var row=messages[middle]; messages[middle]=messages[urgent]; messages[urgent]=row; urgent=middle;
        }
        FormBorderStyle=FormBorderStyle.None; ShowInTaskbar=false; TopMost=true;
        StartPosition=FormStartPosition.Manual; DoubleBuffered=true;
        ClientSize=new Size(292,92); Opacity=.96; BackColor=Color.FromArgb(237,247,247);
        using(var shape=WorkbenchCard.Rounded(ClientRectangle,20)) Region=new Region(shape);
        Location=new Point(area.Left+(area.Width-Width)/2,area.Bottom-Height-20);
        Text=news?"Ava news":"Ava inbox";
        Configure(toggle,74,42,130,35);
        Configure(next,204,42,75,35);
        Configure(close,251,5,32,30);
        close.Text="×"; close.AccessibleName=news?"Close news":"Close inbox";
        close.Click+=delegate { Close(); };
        toggle.Click+=delegate { if(open) Gather(); else Spread(); };
        next.Click+=delegate { Gather(); page=(page+1)%((messages.Length+capacity-1)/capacity); Spread(); };
        Click+=delegate { if(open) Gather(); else Spread(); };
        RefreshControls();
    }
    void Configure(Button b,int x,int y,int w,int h) {
        b.SetBounds(x,y,w,h); b.FlatStyle=FlatStyle.Flat; b.FlatAppearance.BorderSize=0;
        b.BackColor=Color.FromArgb(215,236,237); b.ForeColor=Color.FromArgb(21,76,82);
        b.Cursor=Cursors.Hand; Controls.Add(b);
    }
    void RefreshControls() {
        toggle.Text=news?(open?"Gather stories":"Show stories"):open?"Gather mail":"Open inbox";
        next.Visible=open && messages.Length>capacity;
        next.Text="More ›"; Invalidate();
    }
    Point Source { get {return new Point(Left+Width/2,Top+20);} }
    internal void Spread() {
        open=true;
        int first=page*capacity, count=Math.Min(capacity,messages.Length-first);
        int tiers=(count+columns-1)/columns;
        for(int i=0;i<count;i++) {
            int index=first+i, tier=i/columns, j=i%columns;
            int n=Math.Min(columns,count-tier*columns);
            double offset=j-(n-1)/2.0;
            double u=n==1?0:offset/((n-1)/2.0);
            int pitch=Math.Min(375,(area.Width-12)/n);
            int x=area.Left+area.Width/2+(int)Math.Round(offset*pitch);
            int band=(Top-area.Top-12)/tiers;
            int bend=Math.Max(0,Math.Min(72,(band-195)/2));
            int y=area.Top+band*tier+band/2+(int)Math.Round(bend*(u*u-.5));
            var card=cards[index];
            if(card==null) {
                var r=messages[index];
                card=new WorkbenchCard(false,delegate {},delegate { if(Selected!=null) Selected(Array.IndexOf(original,r)); });
                card.ArticleUrl=news?r[3]:null;
                card.SetMessage(r[0],r[1],r[2],news?"":r[3]); cards[index]=card;
            }
            card.Location=Source; card.Show(this);
            card.FlyIn(area,Source,new Point(x,y),i*42);
        }
        RefreshControls();
    }
    internal void OpenInbox() { if(!open) Spread(); }
    internal void FocusPriority() {
        FocusIndex(urgent);
    }
    internal void FocusOriginal(int index) {
        if(index>=0 && index<original.Length) FocusIndex(Array.IndexOf(messages,original[index]));
    }
    void FocusIndex(int index) {
        if(index<0) return;
        if(page!=index/capacity) { Gather(); page=index/capacity; }
        OpenInbox();
        var card=cards[index];
        if(!card.Visible) card.Show(this);
        card.BringToFront();
        card.FocusEmail();
    }
    internal void Gather() {
        open=false;
        foreach(var card in cards) if(card!=null && card.Visible) card.GatherTo(Source);
        RefreshControls();
    }
    protected override void OnPaint(PaintEventArgs e) {
        var g=e.Graphics; g.SmoothingMode=SmoothingMode.AntiAlias;
        using(var wash=new LinearGradientBrush(ClientRectangle,Color.White,Color.FromArgb(211,232,237),60f)) g.FillRectangle(wash,ClientRectangle);
        for(int i=0;i<3;i++) using(var layer=new SolidBrush(i==2?Color.FromArgb(90,158,166):Color.FromArgb(181-i*19,208,211)))
        using(var path=WorkbenchCard.Rounded(new Rectangle(17+i*2,24+i*6,43,26),6)) g.FillPath(layer,path);
        using(var font=new Font("Segoe UI",11,FontStyle.Bold))
            TextRenderer.DrawText(g,messages.Length+(news?" news stories":" messages"),font,new Point(73,8),Color.FromArgb(24,55,62));
        if(urgent>=0) TextRenderer.DrawText(g,"Needs attention",Font,new Point(74,29),Color.Firebrick);
    }
    protected override void Dispose(bool disposing) {
        if(disposing) foreach(var card in cards) if(card!=null) card.Dispose();
        base.Dispose(disposing);
    }
}
