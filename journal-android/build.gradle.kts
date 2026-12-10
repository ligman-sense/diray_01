plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
}

val webProject = rootProject.layout.projectDirectory.dir("journal-web")
val assetOutput = layout.buildDirectory.dir("generated/journalAssets")

val buildJournalWeb by tasks.registering(Exec::class) {
    workingDir = webProject.asFile
    inputs.files(webProject.asFileTree.matching {
        include("src/**", "public/**", "index.html", "vite.config.ts", "tsconfig.json", "package*.json", ".env*", "e2e/**", "playwright.config.ts")
    })
    outputs.dir(assetOutput)
    val args = listOf("npm", "run", "build", "--", "--mode", "android", "--outDir", assetOutput.get().asFile.absolutePath, "--emptyOutDir")
    val windows = System.getProperty("os.name").startsWith("Windows")
    commandLine(if (windows) listOf("cmd.exe", "/d", "/c") + args else args)
}

android {
    namespace = "com.example.journal"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.example.journal"
        minSdk = 26
        targetSdk = 35
        versionCode = 2
        versionName = "2.0.0"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    sourceSets["main"].assets.srcDir(assetOutput)
}

kotlin { jvmToolchain(17) }

tasks.named("preBuild") {
    dependsOn(buildJournalWeb)
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
}
