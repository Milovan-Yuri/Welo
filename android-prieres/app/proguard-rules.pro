# Room / WorkManager (utilisé par Glance pour le widget) : instanciés par réflexion au démarrage.
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class androidx.room.RoomDatabase { *; }
-keep class androidx.work.impl.WorkDatabase* { *; }
-keep class androidx.startup.** { *; }
-keep class * implements androidx.startup.Initializer { <init>(); }
