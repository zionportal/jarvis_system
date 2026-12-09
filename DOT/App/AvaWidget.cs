using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using System.Threading;

class SourcePill : Form {
    internal class Source { public string url {get;set;} public string title {get;set;} }
    protected override bool ShowWithoutActivation { get { return true; } }
    internal SourcePill(Uri uri, string title, Rectangle area, int slot, Random rng) {
        FormBorderStyle=FormBorderStyle.None; ShowInTaskbar=false; TopMost=true;
        StartPosition=FormStartPosition.Manual;
        BackColor=Color.FromArgb(22,52,62); ForeColor=Color.LightCyan;
        var label=new Label { Text=uri.Host.Replace("www.","")+" ↗", AutoSize=false,
            TextAlign=ContentAlignment.MiddleCenter, Dock=DockStyle.Fill, Cursor=Cursors.Hand };
        Controls.Add(label);
        Size=new Size(Math.Min(area.Width,Math.Max(96,TextRenderer.MeasureText(label.Text,label.Font).Width+24)),32);
        using(var path=new GraphicsPath()) {
            path.AddArc(0,0,32,32,90,180);path.AddArc(Width-32,0,32,32,270,180);path.CloseFigure();Region=new Region(path);
        }
        var tip=new ToolTip();tip.SetToolTip(label,title);
        label.Click+=delegate { try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(uri.AbsoluteUri){UseShellExecute=true}); } catch(System.ComponentModel.Win32Exception) {} };
        int endX=area.Left+rng.Next(Math.Max(1,area.Width-Width+1));
        int band=Math.Max(1,(area.Height-Height)/3);
        int y=area.Top+slot*band+rng.Next(band);
        var clock=System.Diagnostics.Stopwatch.StartNew();
        Action paint=delegate {
            double t=clock.Elapsed.TotalMilliseconds;
            Location=new Point(endX-(int)(60*Math.Max(0,1-t/350)),y);
            Opacity=Math.Max(0,Math.Min(1,Math.Min(t/350,(45000-t)/800)));
        };
        paint();
        var timer=new System.Windows.Forms.Timer {Interval=25};
        timer.Tick+=delegate { if(clock.ElapsedMilliseconds>=45000){Close();return;} paint();timer.Interval=clock.ElapsedMilliseconds>350 && clock.ElapsedMilliseconds<44000 ? 250 : 25; };
        Disposed+=delegate {timer.Dispose();tip.Dispose();};
        timer.Start();
    }
}

class AvaWidget : Form {
    readonly Color navy = Color.FromArgb(19, 29, 43);
    readonly Color ink = Color.FromArgb(238, 245, 252);
    readonly NotifyIcon tray = new NotifyIcon();
    readonly Button arrow = new Button();
    readonly Panel drawer = new Panel();
    readonly Panel bar = new Panel();
    bool expanded, compact;
    Point? anchor; // Bottom-right corner shared by all widget sizes.

    void Place(Point corner) {
        var area=Screen.FromPoint(new Point(corner.X-1,corner.Y-1)).WorkingArea;
        int x=Math.Max(area.Left,Math.Min(corner.X-Width,area.Right-Width));
        int y=Math.Max(area.Top,Math.Min(corner.Y-Height,area.Bottom-Height));
        Location=new Point(x,y);
    }

    void ToggleCompact() {
        compact=!compact;
        expanded=false;
        Arrange();
    }

    static GraphicsPath Outline(Rectangle r, int radius) {
        var path = new GraphicsPath();
        int d = radius * 2;
        path.AddArc(r.Left,r.Top,d,d,180,90);
        path.AddArc(r.Right-d,r.Top,d,d,270,90);
        path.AddArc(r.Right-d,r.Bottom-d,d,d,0,90);
        path.AddArc(r.Left,r.Bottom-d,d,d,90,90);
        path.CloseFigure();
        return path;
    }

    Label Caption(Control parent, string value, int x, int y, int width, float size) {
        var label = new Label { Text=value, Left=x, Top=y, Width=width, Height=31,
            Font=new Font("Segoe UI",size), ForeColor=ink, BackColor=Color.Transparent };
        parent.Controls.Add(label);
        return label;
    }

    void Arrange() {
        int offset = expanded ? 118 : 0;
        Width=compact ? 44 : 308;
        Height=compact ? 44 : 50+offset;
        bar.Size=new Size(Width,compact ? 44 : 50);
        bar.Top = offset;
        drawer.Visible = expanded;
        arrow.Invalidate();
        arrow.AccessibleName = expanded ? "Close drawer" : "Open drawer";
        var area = Screen.FromControl(this).WorkingArea;
        if (!anchor.HasValue) anchor=new Point(area.Right-12,area.Bottom-10);
        Place(anchor.Value);
        bar.Invalidate();
    }

    void Toggle() {
        if (Visible) Hide();
        else { Show(); Arrange(); Activate(); }
    }

    protected override bool ShowFocusCues { get { return false; } }

    [System.Runtime.InteropServices.DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

    protected override void OnHandleCreated(EventArgs e) {
        base.OnHandleCreated(e);
        // Let the compositor own the silhouette so display scaling never resamples a clipped form.
        const int cornerPreference = 33;
        int roundCorners = 2;
        DwmSetWindowAttribute(Handle, cornerPreference, ref roundCorners, sizeof(int));
        const int borderColor = 34;
        int noBorder = unchecked((int)0xfffffffe);
        if (DwmSetWindowAttribute(Handle, borderColor, ref noBorder, sizeof(int)) < 0) {
            const int nonClientRenderingPolicy = 2;
            int disabled = 1;
            DwmSetWindowAttribute(Handle, nonClientRenderingPolicy, ref disabled, sizeof(int));
        }
    }
    protected override CreateParams CreateParams {
        get {
            var style = base.CreateParams;
            style.Style &= ~0x00800000; // Keep the native window border outside the custom chrome.
            return style;
        }
    }

    public AvaWidget() {
        Text="Ava"; FormBorderStyle=FormBorderStyle.None; ShowInTaskbar=false;
        StartPosition=FormStartPosition.Manual; TopMost=true; Width=308; BackColor=navy;
        drawer.Size=new Size(Width,118); bar.Size=new Size(Width,50);
        Controls.Add(drawer); Controls.Add(bar);
        Caption(drawer,"Ava",19,12,84,16).Font = new Font("Segoe UI Semibold",16);
        var voiceStatus=Caption(drawer,"Gemini Live voice",19,46,169,10);
        voiceStatus.ForeColor = Color.FromArgb(178,192,208);
        drawer.Paint += delegate(object sender, PaintEventArgs e) {
            using(var line=new Pen(Color.FromArgb(54,68,85))) { e.Graphics.DrawLine(line,19,74,Width-19,74); e.Graphics.DrawLine(line,19,117,Width-19,117); }
        };
        var connection = Caption(drawer,"Checking Jupiter...",126,17,162,9);
        connection.TextAlign = ContentAlignment.TopRight;
        var timer = new System.Windows.Forms.Timer { Interval=10000 };
        var client = new System.Net.Http.HttpClient(new System.Net.Http.HttpClientHandler { UseProxy=false });
        client.Timeout = TimeSpan.FromSeconds(3);
        EventHandler refresh = async delegate {
            timer.Stop();
            string status = "Jupiter offline";
            try {
                if (await client.GetStringAsync("http://Jupiter:48761/health") == "DOT-Jupiter/1")
                    status = "Jupiter connected";
            } catch (System.Net.Http.HttpRequestException) {} catch (OperationCanceledException) {}
            if (!IsDisposed && !Disposing) { connection.Text=status; connection.ForeColor=status=="Jupiter connected" ? Color.FromArgb(128,224,195) : Color.Silver; timer.Start(); }
        };
        Shown += refresh;
        timer.Tick += refresh;
        FormClosed += delegate { timer.Dispose(); client.Dispose(); };
        Caption(drawer,"Updates",19,86,95,10);
        var update = new Button { Text="Check for updates", FlatStyle=FlatStyle.Flat, ForeColor=ink };
        update.SetBounds(143,81,146,29);
        update.BackColor=Color.FromArgb(41,58,75);
        update.FlatAppearance.BorderSize=0;
        update.Font=new Font("Segoe UI Semibold",9);
        update.Cursor=Cursors.Hand;
        using(var outline=Outline(update.ClientRectangle,12)) update.Region=new Region(outline);
        drawer.Controls.Add(update);
        var meter = new ProgressBar { Visible=false, AccessibleName="Update download progress" };
        meter.SetBounds(143,110,146,5);
        drawer.Controls.Add(meter);
        bool busy=false;
        EventHandler check = async delegate(object sender, EventArgs e) {
            if (busy) return;
            busy=true;
            update.Enabled=false;
            try {
                var latest=await Updates.Latest();
                if (IsDisposed) return;
                if (latest > Updates.Current && sender == update && update.Text=="Update and restart") {
                    update.Text="Downloading...";
                    meter.Value=0;
                    meter.Visible=true;
                    await Updates.Start(delegate(int percent) {
                        if (IsDisposed) return;
                        meter.Style=percent < 0 ? ProgressBarStyle.Marquee : ProgressBarStyle.Continuous;
                        if (percent >= 0) meter.Value=percent;
                        update.Text=percent < 0 ? "Downloading..." : "Downloading " + percent + "%";
                    }, delegate {
                        if (IsDisposed) return;
                        meter.Style=ProgressBarStyle.Continuous;
                        meter.Value=99;
                        update.Text="Verifying update...";
                        drawer.Refresh();
                    });
                    meter.Value=100;
                    update.Text="100% - Restarting...";
                    drawer.Refresh();
                    Close();
                } else update.Text=latest > Updates.Current ? "Update and restart" : "Up to date";
            } catch(Exception error) {
                if (!IsDisposed) {
                    meter.Visible=false;
                    update.Text="Check for updates";
                    if(sender==update) MessageBox.Show(this,Updates.FailureMessage(error),"Ava update");
                }
            } finally { busy=false; if (!IsDisposed) update.Enabled=true; }
        };
        var updateTimer=new System.Windows.Forms.Timer { Interval=900000 };
        update.Click+=check; Shown+=check; updateTimer.Tick+=check; updateTimer.Start();
        FormClosed+=delegate { updateTimer.Dispose(); };
        const int idleOrb=0, connectingOrb=1, readyOrb=2, listeningOrb=3, speakingOrb=4, mutedOrb=5;
        int orb=idleOrb;
        Bitmap orbSheet;
        using (var stream=System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("orb-states.png"))
        using (var image=new Bitmap(stream)) orbSheet=new Bitmap(image);
        FormClosed += delegate { orbSheet.Dispose(); };
        bool micMuted=false;
        var talk = new Button { Text="Talk", AccessibleName="Open Ava voice", FlatStyle=FlatStyle.Flat,
            ForeColor=ink, BackColor=navy, Cursor=Cursors.Hand };
        talk.FlatAppearance.BorderSize=0;
        talk.SetBounds(180,9,65,32);
        Control session=null;
        bool pending=false; string cue="clear";
        var canvas=new NotificationCanvas();
        bool idlePending=false, boardPending=false;
        Action refreshGlow=delegate { bool waiting=idlePending || boardPending || cue!="clear";
            pending=waiting;
            if(idlePending || boardPending) canvas.Present(Screen.FromControl(this)); else canvas.Hide();
            bar.Invalidate();
        };
        Action<bool> setPending=delegate(bool value){ boardPending=value; refreshGlow(); };
        LocationChanged+=delegate { if(idlePending || boardPending) canvas.Present(Screen.FromControl(this)); };
        FormClosed+=delegate { canvas.Dispose(); };
        var cards=new System.Collections.Generic.Dictionary<string,WorkbenchCard>();
        Action<string> showCard=null;
        showCard=delegate(string id) {
            setPending(false);
            WorkbenchCard card;
            if(!cards.TryGetValue(id,out card) || card.IsDisposed) {
                bool project=id=="project";
                card=new WorkbenchCard(project,delegate { showCard(project?"email":"project"); if(project) cards["email"].ExpandEmail(); },
                    delegate { setPending(false); if(session!=null) VoicePanel.FocusCard(session,id); });
                var area=Screen.FromControl(this).WorkingArea;
                int pairWidth=card.Width*2+20;
                int start=Math.Max(area.Left,Math.Min(area.Right-pairWidth,Left+Width/2-pairWidth/2));
                int x=start+(project?0:card.Width+20);
                int y=Top-area.Top>=card.Height+45 ? Top-card.Height-(project?40:14) : Bottom+(project?40:14);
                if(!project) { x=Left+(compact?0:14); y=Top-area.Top>=card.Height+10 ? Top-card.Height-10 : Bottom+10; }
                card.Location=new Point(Math.Max(area.Left,Math.Min(area.Right-card.Width,x)),Math.Max(area.Top,Math.Min(area.Bottom-card.Height,y)));
                cards[id]=card;
            }
            card.Show(this); card.BringToFront();
            if(session!=null) VoicePanel.FocusCard(session,id);
        };
        Action<bool> deliverEmail=delegate(bool unread) {
            showCard("email");
            var monitor=Screen.FromControl(this);
            setPending(unread);
            cards["email"].FlyIn(unread ? canvas.Bounds : monitor.Bounds,
                new Point(Left+(compact?22:36),Bottom-(compact?22:25)));
        };
        InboxTray inboxTray=null;
        ClientBoardForm portfolio=null;
        var pills=new System.Collections.Generic.List<SourcePill>();
        var pillRandom=new Random();
        Action clearPills=delegate { foreach(var pill in pills) pill.Dispose(); pills.Clear(); };
        FormClosed+=delegate {clearPills();};
        Action clearBoard=delegate {
            clearPills();
            if(portfolio!=null) {portfolio.Dispose();portfolio=null;}
            if(inboxTray!=null) {inboxTray.Dispose();inboxTray=null;}
            foreach(var card in cards.Values) card.Dispose();
            cards.Clear(); setPending(false);
        };
        Action<string> portfolioCommand=delegate(string data) {
            if(data=="clear") {clearBoard();return;}
            var state=new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<PortfolioView>(data);
            if(state==null || state.projects==null || state.projects.Length==0 ||
                (state.action=="open" && (state.selected<0 || state.selected>=state.projects.Length)))return;
            if(portfolio==null || portfolio.IsDisposed) {
                clearBoard();
                portfolio=new ClientBoardForm(Screen.FromControl(this).WorkingArea,delegate(int i){
                    if(session!=null) VoicePanel.FocusCard(session,portfolio.Weather?(i<0?"weatherback":"weather"+i):portfolio.Gaming?(i<0?"stoback":"sto"+i):portfolio.Sports?(i<0?"bengalsback":"bengals"+i):"kyle"+i);
                });
                portfolio.PlayerSelected=delegate(string id){if(session!=null)VoicePanel.FocusCard(session,"player"+id);};
                portfolio.Present(state);portfolio.Show(this);
            } else portfolio.Present(state);
        };
        string inboxJson=null;
        Action<string,string> showInbox=delegate(string action,string json) {
            var rows=new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<string[][]>(json);
            bool news=action=="news";
            if(rows==null || rows.Length<1 || rows.Length>7 || Array.Exists(rows,r=>r==null || r.Length!=4)) return;
            if(inboxTray==null || inboxTray.IsDisposed || inboxJson!=json) {
            inboxJson=json;
            if(inboxTray!=null) inboxTray.Dispose();
            setPending(false);
            inboxTray=new InboxTray(rows,Screen.FromControl(this).WorkingArea,news);
            inboxTray.Selected=delegate(int selected) { if(session!=null) VoicePanel.FocusCard(session,(news?"story":"mail")+selected); };
            inboxTray.Show(this);
            }
            if(news || action=="open_inbox") inboxTray.OpenInbox();
            int index;
            if(action.StartsWith("detail") && int.TryParse(action.Substring(6),out index)) inboxTray.FocusOriginal(index);
            if(action=="priority") inboxTray.FocusPriority();
        };
        int[] history=new int[10];
        var mute=new Button { Text="Mute", Visible=false, FlatStyle=FlatStyle.Flat, ForeColor=ink };
        mute.SetBounds(195,42,92,28);
        drawer.Controls.Add(mute);
        System.Speech.Recognition.SpeechRecognitionEngine wake=null;
        var wakeOff=System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"DOT","wake.disabled");
        var wakeOn=System.IO.Path.Combine(System.IO.Path.GetDirectoryName(wakeOff),"wake.enabled");
        bool handsFree=System.IO.File.Exists(wakeOn) && !System.IO.File.Exists(wakeOff);
        bool phoneActive=false;
        Action beginCall=null;
        Action stopWake=delegate {
            var old=wake;
            wake=null;
            if(old!=null) old.Dispose();
        };
        Action listen=delegate {
            if(phoneActive || !handsFree || session!=null || wake!=null || Disposing || IsDisposed) return;
            try {
                wake=new System.Speech.Recognition.SpeechRecognitionEngine(new System.Globalization.CultureInfo("en-US"));
                var engine=wake;
                var words=new System.Speech.Recognition.GrammarBuilder("Hey Jarvis");
                words.Culture=engine.RecognizerInfo.Culture;
                engine.LoadGrammar(new System.Speech.Recognition.Grammar(words));
                engine.SpeechRecognized+=delegate(object sender,System.Speech.Recognition.SpeechRecognizedEventArgs e) {
                    if(e.Result.Confidence<0.75f || !IsHandleCreated || IsDisposed) return;
                    BeginInvoke(new Action(delegate { if(wake==engine && handsFree && session==null) beginCall(); }));
                };
                engine.SetInputToDefaultAudioDevice();
                engine.RecognizeAsync(System.Speech.Recognition.RecognizeMode.Multiple);
            } catch(Exception) {
                stopWake();
                voiceStatus.Text="Wake unavailable; use Talk";
            }
        };
        Control idlePanel=null;
        Action stopAlerts=delegate {
            if(idlePanel!=null) { idlePanel.Dispose(); idlePanel=null; }
            if(idlePending) { idlePending=false; cue="clear"; refreshGlow(); }
        };
        Action<string> displayMessage=delegate(string message) {
                if(message.StartsWith("citations:")) {
                    SourcePill.Source[] sources;
                    try { sources=new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<SourcePill.Source[]>(message.Substring(10)); }
                    catch(ArgumentException){return;}
                    if(sources==null)return;
                    clearPills();
                    foreach(var source in sources) {
                        Uri uri;
                        if(source==null || !Uri.TryCreate(source.url,UriKind.Absolute,out uri) || uri.Scheme!="https" || uri.UserInfo.Length!=0)continue;
                        var pill=new SourcePill(uri,source.title,Screen.FromControl(this).WorkingArea,pills.Count,pillRandom);
                        pills.Add(pill);pill.Show();
                        if(pills.Count==3)break;
                    }
                } else if(message.StartsWith("board:")) portfolioCommand(message.Substring(6));
                else if(message.StartsWith("news:") || message.StartsWith("inbox:") || message.StartsWith("open_inbox:") || message.StartsWith("priority:") || message.StartsWith("detail") && message.Contains(":")) {
                    int split=message.IndexOf(':'); showInbox(message.Substring(0,split),message.Substring(split+1));
                }
                else if(message=="cue:red" || message=="cue:orange" || message=="cue:clear") { cue=message.Substring(4); refreshGlow(); }
                else if(message=="card:alert") { setPending(true); }
                else if(message=="card:email") deliverEmail(false);
                else if(message=="card:project") showCard("project");
        };
        Action startAlerts=delegate {
            if(idlePanel!=null || session!=null || IsDisposed || Disposing) return;
            idlePanel=VoicePanel.Start(this,delegate(string message) {
                if(session!=null) return;
                if(message=="phone:on" || message=="phone:off") {
                    bool active=message=="phone:on";
                    if(active!=phoneActive) {
                        phoneActive=active; talk.Enabled=!active; talk.Text=active?"Phone":"Talk";
                        voiceStatus.Text=active?"Talking on phone":"Ready";
                        if(active) stopWake(); else listen();
                    }
                    return;
                }
                if(message.StartsWith("display:")) { displayMessage(message.Substring(8)); return; }
                if(session!=null || (message!="pending" && message!="clear" && message!="red" && message!="orange")) return;
                bool waiting=message!="clear";
                if(idlePending!=waiting || cue!=message) { cue=message; idlePending=waiting; refreshGlow(); }
            },true);
        };
        Action<string> finish=delegate(string status) {
            var previous=session;
            session=null; cue="clear"; refreshGlow();
            orb=idleOrb; micMuted=false;
            if (previous!=null) previous.Dispose();
            voiceStatus.Text=status;
            talk.Text="Talk";
            mute.Visible=false;
            listen(); startAlerts();
            Array.Clear(history,0,history.Length);
            bar.Invalidate();
        };
        beginCall=delegate {
            if(phoneActive || session!=null) return;
            stopWake(); stopAlerts(); orb=connectingOrb; bar.Invalidate();
            voiceStatus.Text="Connecting...";
            talk.Text="Cancel";
            session=VoicePanel.Start(this,delegate(string message) {
                if(System.Text.RegularExpressions.Regex.IsMatch(message, @"^pair:[0-9]{6}$")) {
                    expanded=true; compact=false; Arrange(); voiceStatus.Text="Approve "+message.Substring(5)+" on Jupiter";
                } else if (message.StartsWith("level:")) {
                    int level;
                    if (!int.TryParse(message.Substring(6),out level)) return;
                    Array.Copy(history,1,history,0,history.Length-1);
                    history[history.Length-1]=Math.Min(12,Math.Max(1,level));
                    bar.Invalidate();
                } else if (message.StartsWith("orb:")) {
                    bool listening=message=="orb:listening", speaking=message=="orb:speaking";
                    orb=speaking ? speakingOrb : micMuted ? mutedOrb : listening ? listeningOrb : readyOrb;
                    voiceStatus.Text=listening ? "Listening to you" : speaking ? "Ava speaking" : micMuted ? "Mic muted" : "Ready";
                    bar.Invalidate();
                } else if (message=="active") {
                    orb=readyOrb; bar.Invalidate();
                    voiceStatus.Text="Voice connected"; talk.Text="End"; mute.Text="Mute"; mute.Visible=true;
                } else if (message=="muted" || message=="unmuted") {
                    micMuted=message=="muted";
                    if (orb!=speakingOrb) orb=micMuted ? mutedOrb : readyOrb;
                    bar.Invalidate();
                    mute.Text=message=="muted" ? "Unmute" : "Mute";
                    voiceStatus.Text=message=="muted" ? "Mic muted" : "Voice connected";
                } else if (message.StartsWith("error:") || message=="ended") {
                    BeginInvoke(new Action(delegate { finish(message=="ended" ? "Call ended" : message.Substring(6)); }));
                } else displayMessage(message);
            });
        };
        talk.Click+=delegate { if(session==null) beginCall(); else finish("Call ended"); };
        Shown+=delegate { if(Array.IndexOf(Environment.GetCommandLineArgs(),"--self-test")<0) { listen(); startAlerts(); } };
        FormClosed+=delegate { stopWake(); stopAlerts(); };
        mute.Click += delegate { if (session!=null) VoicePanel.ToggleMute(session); };
        bar.Controls.Add(talk);
        bar.Paint += delegate(object sender, PaintEventArgs e) {
            e.Graphics.SmoothingMode=SmoothingMode.AntiAlias;
            if (compact) e.Graphics.TranslateTransform(-14,-3);
            if(pending) using(var ring=new Pen(cue=="red"?Color.Red:Color.DarkOrange,4)) e.Graphics.DrawEllipse(ring,17,6,38,38);
            e.Graphics.InterpolationMode=InterpolationMode.HighQualityBicubic;
            e.Graphics.DrawImage(orbSheet,new Rectangle(18,7,36,36),orb*96,0,96,96,GraphicsUnit.Pixel);
            if (compact) return;
            using (var pen = new Pen(Color.FromArgb(112,207,210),2.5f)) {
                pen.StartCap=pen.EndCap=LineCap.Round;
                int[] levels=session==null ? new int[]{1,3,6,4,10,7,3,5,2,1} : history;
                for(int i=0;i<levels.Length;i++)
                    e.Graphics.DrawLine(pen,88+i*6,25-levels[i],88+i*6,25+levels[i]);
            }
        };
        Point press=Point.Empty, origin=Point.Empty;
        bool held=false, moved=false;
        bar.MouseDown += delegate(object sender, MouseEventArgs e) {
            if (e.Button!=MouseButtons.Left || (!compact && e.X>60)) return;
            press=Cursor.Position; origin=Location; held=true; moved=false;
            bar.Capture=true;
        };
        bar.MouseMove += delegate(object sender, MouseEventArgs e) {
            bar.Cursor=held || compact || e.X<=60 ? Cursors.Hand : Cursors.Default;
            if (!held) return;
            int dx=Cursor.Position.X-press.X, dy=Cursor.Position.Y-press.Y;
            if (!moved && Math.Abs(dx)<SystemInformation.DragSize.Width/2 &&
                Math.Abs(dy)<SystemInformation.DragSize.Height/2) return;
            moved=true;
            Place(new Point(origin.X+dx+Width,origin.Y+dy+Height));
            anchor=new Point(Right,Bottom);
        };
        bar.MouseUp += delegate(object sender, MouseEventArgs e) {
            if (!held || e.Button!=MouseButtons.Left) return;
            held=false; bar.Capture=false;
            if (!moved) ToggleCompact();
        };
        bar.MouseCaptureChanged += delegate { if (!bar.Capture) held=false; };
        var hint=new ToolTip();
        hint.SetToolTip(bar,"Click the orb to resize. Drag it to move Ava.");
        FormClosed += delegate { hint.Dispose(); };
        arrow.SetBounds(255,5,41,40); arrow.FlatStyle=FlatStyle.Flat;
        arrow.FlatAppearance.BorderSize=0; arrow.TabStop=false; arrow.ForeColor=ink; arrow.Font=new Font("Segoe UI",16);
        arrow.BackColor=navy; arrow.Cursor=Cursors.Hand;
        arrow.Paint += delegate(object sender, PaintEventArgs e) {
            e.Graphics.SmoothingMode=SmoothingMode.AntiAlias;
            int direction=expanded ? 1 : -1;
            using(var pen=new Pen(ink,1.6f)) e.Graphics.DrawLines(pen,new Point[]{
                new Point(15,20-2*direction),new Point(20,20+3*direction),new Point(25,20-2*direction)});
        };
        arrow.Click += delegate { expanded=!expanded; Arrange(); }; bar.Controls.Add(arrow);
        tray.Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath); tray.Text="Ava";
        tray.ContextMenuStrip=new ContextMenuStrip();
        tray.ContextMenuStrip.Items.Add("Show / hide Ava",null,delegate { Toggle(); });
        tray.ContextMenuStrip.Items.Add("Preview sample email",null,delegate { deliverEmail(false); });
        var wakeOption=new ToolStripMenuItem("Listen for Hey Jarvis") { Checked=handsFree, CheckOnClick=true };
        wakeOption.CheckedChanged+=delegate {
            handsFree=wakeOption.Checked;
            if(handsFree) { System.IO.Directory.CreateDirectory(System.IO.Path.GetDirectoryName(wakeOn)); System.IO.File.WriteAllText(wakeOn,""); System.IO.File.Delete(wakeOff); listen(); }
            else { stopWake();System.IO.Directory.CreateDirectory(System.IO.Path.GetDirectoryName(wakeOff));System.IO.File.WriteAllText(wakeOff,""); }
        };
        tray.ContextMenuStrip.Items.Add(wakeOption);
        tray.ContextMenuStrip.Items.Add("Exit Ava",null,delegate { Close(); });
        tray.MouseClick += delegate(object sender, MouseEventArgs e) { if(e.Button==MouseButtons.Left) Toggle(); };
        tray.Visible=true; Arrange(); ActiveControl=null;
    }

    protected override void OnFormClosed(FormClosedEventArgs e) {
        tray.Visible=false; tray.Dispose(); base.OnFormClosed(e);
    }

    [STAThread] static void Main(string[] args) {
        AppDomain.CurrentDomain.AssemblyResolve += VoiceLibraries.Resolve;
        if(args.Length==1 && args[0]=="--weather-preview") {
            Application.EnableVisualStyles();
            string[] names={"Today","Daylight","Next six hours","Three-day outlook","Local radar map"};
            string[] summaries={"32 F now","Sunrise 7:08 AM / sunset 4:17 PM","10 PM: 32 F","Tuesday: High 45 F, low 32 F","Racine, Wisconsin"};
            var topics=new PortfolioProject[names.Length];
            for(int i=0;i<topics.Length;i++)topics[i]=new PortfolioProject {
                name=names[i],preview=summaries[i],source=i==4?"National Weather Service":"Preview data",
                items=new[]{new[]{names[i],summaries[i]}},url=i==4?"https://radar.weather.gov/station/kmkx":"https://open-meteo.com/"
            };
            topics[0].degrees="32°";topics[0].condition="Mostly cloudy";topics[0].symbol="☁";
            topics[2].items=new[]{new[]{"10 PM","32 F"},new[]{"11 PM","31 F"},new[]{"12 AM","30 F"}};
            topics[3].items=new[]{new[]{"Tuesday","High 45 F, low 32 F"},new[]{"Wednesday","High 46 F, low 28 F"},new[]{"Thursday","High 40 F, low 34 F"}};
            using(var board=new ClientBoardForm(Screen.PrimaryScreen.WorkingArea,delegate {})){
                board.Text="AVA Widget Preview";
                board.KeyPreview=true;
                board.KeyDown+=delegate(object sender, KeyEventArgs e){if(e.KeyCode==Keys.Escape)board.Close();};
                board.Present(new PortfolioView {kind="weather",label="Racine",action="show",selected=-1,projects=topics});
                Application.Run(board);
            }
            return;
        }
        if(args.Length==2 && args[0]=="--card-preview") {
            using(var canvas=new Bitmap(730,260))
            using(var graphics=Graphics.FromImage(canvas)) {
                graphics.Clear(Color.FromArgb(19,29,43));
                for(int i=0;i<2;i++) using(var card=new WorkbenchCard(i==1,delegate {},delegate {}))
                using(var tile=new Bitmap(card.Width,card.Height)) {
                    card.DrawToBitmap(tile,card.ClientRectangle);
                    graphics.DrawImageUnscaled(tile,10+i*360,10);
                }
                canvas.Save(args[1],System.Drawing.Imaging.ImageFormat.Png);
            }
            return;
        }
        if (args.Length==3 && args[0]=="--apply") {
            try { Updates.Apply(args[1],args[2]); }
            catch(Exception error) { MessageBox.Show(error.Message,"Ava update"); }
            return;
        }
        if (args.Length==2 && args[0]=="--cleanup") {
            string stage=System.IO.Path.GetFullPath(args[1]);
            if (System.IO.Path.GetDirectoryName(stage)==Application.StartupPath &&
                System.Text.RegularExpressions.Regex.IsMatch(System.IO.Path.GetFileName(stage),@"^update-[a-f0-9-]{36}\.exe$")) {
                for(int attempt=0; attempt<20; attempt++) {
                    try { System.IO.File.Delete(stage); break; }
                    catch(System.IO.IOException) { Thread.Sleep(100); }
                }
            }
        }
        bool first;
        using(var guard=new Mutex(true,"Local\\PantheonAvaWidget",out first)) {
            if(!first) return;
            Application.EnableVisualStyles();
            using(var app=new AvaWidget()) {
                if(Array.IndexOf(args,"--self-test")>=0) {
                    app.Show(); app.expanded=true; app.Arrange();
                    if(!app.drawer.Visible || app.Height!=168) throw new Exception("Drawer failed");
                    app.Toggle(); if(app.Visible) throw new Exception("Hide failed");
                    app.Toggle(); app.expanded=false; app.Arrange();
                    if(!app.Visible || app.Height!=50) throw new Exception("Restore failed");
                    var corner=new Point(app.Right,app.Bottom);
                    app.ToggleCompact();
                    if (app.Width!=44 || app.Height!=44 || app.drawer.Visible) throw new Exception("Compact failed");
                    app.ToggleCompact();
                    if (app.Width!=308 || app.Right!=corner.X || app.Bottom!=corner.Y) throw new Exception("Position restore failed");
                    using(var overlay=new NotificationCanvas()) {
                        var monitor=Screen.FromControl(app);
                        overlay.Present(monitor);
                        if(!overlay.Visible || overlay.Bounds!=monitor.Bounds) throw new Exception("Canvas bounds failed");
                    }
                    using(var glow=NotificationCanvas.PaintGlow(new Size(300,200),48)) {
                        if(glow.GetPixel(0,100).A<=glow.GetPixel(24,100).A || glow.GetPixel(48,100).A!=0)
                            throw new Exception("Glow falloff failed");
                    }
                    using(var email=new WorkbenchCard(false,delegate {},delegate {})) {
                        if(email.ClientSize.Width!=334) throw new Exception("Envelope size failed");
                        email.Location=app.Location;
                        var area=Screen.FromRectangle(email.Bounds).WorkingArea;
                        email.Show();
                        var screen=Screen.FromControl(app).Bounds;
                        email.FlyIn(screen,new Point(app.Left,app.Top));
                        var arrival=System.Diagnostics.Stopwatch.StartNew();
                        while(arrival.ElapsedMilliseconds<900) { Application.DoEvents(); Thread.Sleep(10); }
                        if(email.Width!=334 || email.Left+email.Width/2!=screen.Left+screen.Width/2 || email.Top+email.Height/2!=screen.Top+screen.Height/2)
                            throw new Exception("Closed envelope arrival failed");
                        email.ExpandEmail();
                        var wait=System.Diagnostics.Stopwatch.StartNew();
                        while(email.ClientSize.Width!=350 && wait.ElapsedMilliseconds<2000) { Application.DoEvents(); Thread.Sleep(10); }
                        if(email.Left+email.Width/2!=area.Left+area.Width/2 || email.Top+email.Height/2!=area.Top+area.Height/2)
                            throw new Exception("Email landing position failed");
                        if(email.ClientSize.Width!=350) throw new Exception("Email expansion failed");
                    }
                    app.Close(); return;
                }
                if (args.Length==2 && args[0]=="--cleanup")
                    app.Shown += delegate { app.tray.ShowBalloonTip(4000,"Ava updated","Version " + Updates.Current + " is ready.",ToolTipIcon.Info); };
                Application.Run(app);
            }
        }
    }
}


