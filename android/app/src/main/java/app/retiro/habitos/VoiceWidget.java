package app.retiro.habitos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import java.util.UUID;

public class VoiceWidget extends AppWidgetProvider {
    static boolean isVoiceIntent(Context ctx,Intent intent){
        String saved=ctx.getSharedPreferences("widget",0).getString("ticket",null);
        return saved!=null && intent!=null && saved.equals(intent.getStringExtra("ticket"));
    }
    @Override public void onUpdate(Context ctx,AppWidgetManager manager,int[] ids){
        SharedPreferences prefs=ctx.getSharedPreferences("widget",0);
        String ticket=prefs.getString("ticket",null);
        if(ticket==null){ticket=UUID.randomUUID().toString();prefs.edit().putString("ticket",ticket).apply();}
        Intent start=new Intent(ctx,MainActivity.class).putExtra("ticket",ticket);
        PendingIntent tap=PendingIntent.getActivity(ctx,1,start,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        for(int id:ids){
            RemoteViews views=new RemoteViews(ctx.getPackageName(),R.layout.voice_widget);
            views.setOnClickPendingIntent(R.id.voice_widget,tap);
            manager.updateAppWidget(id,views);
        }
    }
}
