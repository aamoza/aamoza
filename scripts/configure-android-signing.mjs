import fs from 'node:fs';
import path from 'node:path';

const gradlePath = path.join('android', 'app', 'build.gradle');
const source = fs.readFileSync(gradlePath, 'utf8');

if (source.includes('signingConfigs')) {
  console.log('signingConfigs already configured in build.gradle; skipping.');
  process.exit(0);
}

const pattern = /buildTypes\s*\{\s*release\s*\{/;
if (!pattern.test(source)) {
  throw new Error('Could not locate buildTypes { release { in android/app/build.gradle');
}

const replacement = `signingConfigs {
        release {
            storeFile file("aamoza-release.jks")
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.release`;

const updated = source.replace(pattern, replacement);
fs.writeFileSync(gradlePath, updated, 'utf8');
console.log('Configured Android release signing in android/app/build.gradle.');
