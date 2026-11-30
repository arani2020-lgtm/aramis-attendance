import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val localProps = Properties().apply {
    val f = rootProject.file("local.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "com.aramis.attendance"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.aramis.attendance"
        minSdk = 24
        targetSdk = 35
        versionCode = 10
        versionName = "2.5.0"
    }

    signingConfigs {
        create("release") {
            val sp = localProps.getProperty("release.storeFile")
            if (sp != null && file(sp).exists()) {
                storeFile = file(sp)
                storePassword = localProps.getProperty("release.storePassword")
                keyAlias = localProps.getProperty("release.keyAlias")
                keyPassword = localProps.getProperty("release.keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            val sp = localProps.getProperty("release.storeFile")
            if (sp != null && file(sp).exists()) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    testImplementation("junit:junit:4.13.2")
}
