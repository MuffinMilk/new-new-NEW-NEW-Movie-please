plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val tvAppUrl: String = (project.findProperty("TV_APP_URL") as String?)
    ?.takeIf { it.startsWith("https://") }
    ?: "https://movies-rose-gamma.vercel.app"

android {
    namespace = "com.awdrextv.firetv"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.awdrextv.firetv"
        minSdk = 23
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"

        val escapedUrl = tvAppUrl.replace("\"", "\\\"")
        buildConfigField("String", "TV_APP_URL", "\"$escapedUrl\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}
