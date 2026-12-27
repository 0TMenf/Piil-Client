// Piil Android 客户端 — app 模块
// 应用名：Piil · 包名：top.pinkoc.piil · 开发/训练方：Pinkoc
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "top.pinkoc.piil"
    compileSdk = 35

    defaultConfig {
        applicationId = "top.pinkoc.piil"
        minSdk = 24
        targetSdk = 34
        versionCode = 10400
        versionName = "1.4.0" // 与 AppConfig.APP_VERSION、update-core.js 保持一致
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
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
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.core:core-ktx:1.13.1")
}
