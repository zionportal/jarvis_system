using System;
using System.Drawing;
using System.Reflection;
using System.Windows.Forms;
using System.Web.Script.Serialization;

internal static class WeatherSnapshot {
    [STAThread] static void Main(string[] args) {
        Application.EnableVisualStyles();
        var assembly=Assembly.LoadFrom(args[0]);
        var type=assembly.GetType("ClientBoardForm",true);
        const BindingFlags members=BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public;
        using(var board=(Form)Activator.CreateInstance(type,new object[]{new Rectangle(0,0,1536,816),new Action<int>(delegate {})})){
            const string fixture=@"{""kind"":""weather"",""label"":""Racine"",""action"":""priority"",""selected"":-1,""projects"":[
{""name"":""Today"",""degrees"":""32°"",""symbol"":""☁"",""condition"":""Mostly cloudy"",""preview"":""32 F now""},
{""name"":""Daylight"",""preview"":""Sunrise 7:08 AM / sunset 4:17 PM""},
{""name"":""Next six hours"",""source"":""Open-Meteo"",""items"":[[""10 PM"",""32 F""],[""11 PM"",""31 F""],[""12 AM"",""30 F""]]},
{""name"":""Three-day outlook"",""source"":""Open-Meteo"",""items"":[[""Tuesday"",""High 45 F, low 32 F""],[""Wednesday"",""High 46 F, low 28 F""],[""Thursday"",""High 40 F, low 34 F""]]},
{""name"":""Local radar map"",""source"":""National Weather Service"",""preview"":""Racine, Wisconsin""}]}";
            var view=new JavaScriptSerializer().Deserialize(fixture,assembly.GetType("PortfolioView",true));
            type.GetMethod("Present").Invoke(board,new[]{view});
            type.GetMethod("StopThumbnail",members).Invoke(board,null);
            type.GetField("thumbnailFailed",members).SetValue(board,true);
            using(var image=new Bitmap(board.Width,board.Height)){
                board.DrawToBitmap(image,board.ClientRectangle);
                image.Save(args[1],System.Drawing.Imaging.ImageFormat.Png);
            }
        }
    }
}
