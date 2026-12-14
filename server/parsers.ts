import path from 'node:path';
import YAML from 'yaml';
import { pathExists, readTextSafe } from './fsBrowser.js';
import type {
  DependencyInfo,
  PlatformInfo,
  PlatformKey,
  ProjectKind,
  VersionsInfo,
} from './types.js';

export interface ParsedProjectMetadata {
  isFlutterProject: boolean;
  packageName: string;
  description: string | null;
  repositoryUrl: string | null;
  projectKind: ProjectKind;
  dependenciesCount: number;
  devDependenciesCount: number;
  transitiveDependenciesCount: number;
  dependencies: DependencyInfo[];
  platforms: PlatformInfo[];
  versions: VersionsInfo;
}

function parseProperties(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('!')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim();
    result[key] = val;
  }
  return result;
}

function cleanValue(val: string | undefined | null): string | null {
  if (!val) return null;
  const trimmed = val.trim().replace(/^["']|["']$/g, '');
  return trimmed.length > 0 ? trimmed : null;
}

function parseVersionSplit(rawVersion: string | null): {
  appVersion: string | null;
  versionName: string | null;
  versionCode: string | null;
} {
  if (!rawVersion) return { appVersion: null, versionName: null, versionCode: null };
  const cleaned = rawVersion.trim();
  const plusIdx = cleaned.indexOf('+');
  if (plusIdx !== -1) {
    return {
      appVersion: cleaned,
      versionName: cleaned.slice(0, plusIdx) || null,
      versionCode: cleaned.slice(plusIdx + 1) || null,
    };
  }
  return {
    appVersion: cleaned,
    versionName: cleaned,
    versionCode: null,
  };
}

function parsePlistValue(plistText: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`<key>\\s*${escaped}\\s*</key>\\s*<string>([\\s\\S]*?)</string>`, 'i');
  const match = plistText.match(regex);
  return match ? match[1].trim() : null;
}

function parseAndroidStrings(xml: string): Record<string, string> {
  const map: Record<string, string> = {};
  const regex = /<string\s+name=["']([^"']+)["'][^>]*>([\s\S]*?)<\/string>/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(xml)) !== null) {
    map[m[1]] = m[2].trim();
  }
  return map;
}

function parseFirstMatch(text: string, patterns: RegExp[]): string | null {
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1]) {
      const cleaned = cleanValue(m[1]);
      if (cleaned) return cleaned;
    }
  }
  return null;
}

function parseAndroidLabel(manifestXml: string): string | null {
  // Match <application ... android:label="..." ...>
  const appBlock = manifestXml.match(/<application\b([\s\S]*?)>/i);
  if (appBlock) {
    const labelMatch = appBlock[1].match(/android:label\s*=\s*["']([^"']+)["']/i);
    if (labelMatch?.[1]) return labelMatch[1].trim();
  }
  const fallback = manifestXml.match(/android:label\s*=\s*["']([^"']+)["']/i);
  return fallback?.[1]?.trim() ?? null;
}

export async function parseFlutterProjectMetadata(
  projectPath: string,
  folderName: string
): Promise<ParsedProjectMetadata> {
  const pubspecRaw = await readTextSafe(path.join(projectPath, 'pubspec.yaml'));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let pubspec: Record<string, any> = {};
  if (pubspecRaw) {
    try {
      const parsed = YAML.parse(pubspecRaw);
      if (parsed && typeof parsed === 'object') {
        pubspec = parsed;
      }
    } catch {
      // Fallback minimal regex extraction if YAML has minor syntax quirks
      const nameM = pubspecRaw.match(/^name:\s*(.+)$/m);
      const verM = pubspecRaw.match(/^version:\s*(.+)$/m);
      if (nameM) pubspec.name = cleanValue(nameM[1]);
      if (verM) pubspec.version = cleanValue(verM[1]);
    }
  }

  const deps = (pubspec.dependencies && typeof pubspec.dependencies === 'object') ? pubspec.dependencies : {};
  const devDeps = (pubspec.dev_dependencies && typeof pubspec.dev_dependencies === 'object') ? pubspec.dev_dependencies : {};
  const hasFlutterDep =
    (deps.flutter && typeof deps.flutter === 'object' && deps.flutter.sdk === 'flutter') ||
    Boolean(deps.flutter) ||
    (devDeps.flutter_test && typeof devDeps.flutter_test === 'object' && devDeps.flutter_test.sdk === 'flutter') ||
    Boolean(pubspec.flutter);

  const metadataRaw = await readTextSafe(path.join(projectPath, '.metadata'));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let metadata: Record<string, any> = {};
  if (metadataRaw) {
    try {
      const parsed = YAML.parse(metadataRaw);
      if (parsed && typeof parsed === 'object') metadata = parsed;
    } catch {
      // ignore
    }
  }

  const isFlutterProject = Boolean(hasFlutterDep || metadataRaw);

  const packageName =
    typeof pubspec.name === 'string' && pubspec.name.trim() ? pubspec.name.trim() : folderName;
  const description =
    typeof pubspec.description === 'string' && pubspec.description.trim()
      ? pubspec.description.trim()
      : null;

  const repositoryUrl =
    (typeof pubspec.repository === 'string' && pubspec.repository.trim()) ||
    (typeof pubspec.homepage === 'string' && pubspec.homepage.trim()) ||
    null;

  // Determine project kind
  let projectKind: ProjectKind = isFlutterProject ? 'app' : 'dart';
  const metaType = typeof metadata.project_type === 'string' ? metadata.project_type.toLowerCase() : null;
  if (metaType === 'plugin') projectKind = 'plugin';
  else if (metaType === 'package') projectKind = 'package';
  else if (metaType === 'module') projectKind = 'module';
  else if (metaType === 'app') projectKind = 'app';
  else if (pubspec.flutter?.plugin) projectKind = 'plugin';
  else if (pubspec.flutter?.module) projectKind = 'module';

  // Read pubspec.lock for resolved SDK constraints and locked package versions
  const lockRaw = await readTextSafe(path.join(projectPath, 'pubspec.lock'));
  let dartLockConstraint: string | null = null;
  let flutterLockConstraint: string | null = null;
  const lockedPackages = new Map<
    string,
    { version: string | null; source: string | null; dependency: string | null }
  >();
  let transitiveDependenciesCount = 0;

  if (lockRaw) {
    try {
      const lockParsed = YAML.parse(lockRaw);
      if (lockParsed && typeof lockParsed === 'object') {
        if (lockParsed.sdks && typeof lockParsed.sdks === 'object') {
          if (typeof lockParsed.sdks.dart === 'string') {
            dartLockConstraint = lockParsed.sdks.dart.trim();
          }
          if (typeof lockParsed.sdks.flutter === 'string') {
            flutterLockConstraint = lockParsed.sdks.flutter.trim();
          }
        }
        if (lockParsed.packages && typeof lockParsed.packages === 'object') {
          for (const [pkgName, pkgObj] of Object.entries(lockParsed.packages)) {
            if (!pkgObj || typeof pkgObj !== 'object') continue;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const p = pkgObj as Record<string, any>;
            const depKind = typeof p.dependency === 'string' ? p.dependency : null;
            if (depKind === 'transitive') transitiveDependenciesCount++;
            lockedPackages.set(pkgName, {
              version: p.version !== undefined && p.version !== null ? String(p.version) : null,
              source: typeof p.source === 'string' ? p.source : null,
              dependency: depKind,
            });
          }
        }
      }
    } catch {
      const sdksBlock = lockRaw.match(/^sdks:\s*\n((?:\s+.+\n?)*)/m);
      if (sdksBlock) {
        const dartM = sdksBlock[1].match(/^\s+dart:\s*["']?([^"'\n]+)["']?/m);
        const flM = sdksBlock[1].match(/^\s+flutter:\s*["']?([^"'\n]+)["']?/m);
        dartLockConstraint = dartM?.[1]?.trim() ?? null;
        flutterLockConstraint = flM?.[1]?.trim() ?? null;
      }
    }
  }

  const normalizeSource = (src: string | null | undefined): DependencyInfo['source'] => {
    if (src === 'hosted' || src === 'sdk' || src === 'git' || src === 'path') return src;
    return src ? 'other' : 'hosted';
  };

  const buildDependencyList = (): DependencyInfo[] => {
    const out: DependencyInfo[] = [];
    const sections: [
      DependencyInfo['section'],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      Record<string, any> | undefined,
    ][] = [
      ['dependencies', deps],
      ['dev_dependencies', devDeps],
      [
        'dependency_overrides',
        pubspec.dependency_overrides && typeof pubspec.dependency_overrides === 'object'
          ? pubspec.dependency_overrides
          : undefined,
      ],
    ];

    for (const [section, mapObj] of sections) {
      if (!mapObj || typeof mapObj !== 'object') continue;
      for (const [name, spec] of Object.entries(mapObj)) {
        const locked = lockedPackages.get(name);
        let constraint = 'any';
        let source: DependencyInfo['source'] = locked ? normalizeSource(locked.source) : 'hosted';
        let detail: string | null = null;

        if (typeof spec === 'string') {
          constraint = spec.trim() || 'any';
        } else if (typeof spec === 'number') {
          constraint = String(spec);
        } else if (spec && typeof spec === 'object') {
          if (typeof spec.sdk === 'string') {
            source = 'sdk';
            constraint = `sdk: ${spec.sdk}`;
            detail = spec.sdk;
          } else if (typeof spec.path === 'string') {
            source = 'path';
            constraint = 'local path';
            detail = spec.path;
          } else if (spec.git) {
            source = 'git';
            if (typeof spec.git === 'string') {
              constraint = 'git';
              detail = spec.git;
            } else if (typeof spec.git === 'object') {
              constraint = spec.git.ref ? `git@${spec.git.ref}` : 'git';
              detail = typeof spec.git.url === 'string' ? spec.git.url : null;
            }
          } else if (spec.version !== undefined && spec.version !== null) {
            constraint = String(spec.version);
          } else {
            source = 'other';
            constraint = 'custom';
          }
        }

        out.push({
          name,
          section,
          constraint,
          resolvedVersion: locked?.version ?? null,
          source,
          detail,
        });
      }
    }
    return out;
  };

  const dependencies = buildDependencyList();

  // FVM config (.fvm/fvm_config.json or .fvmrc)
  let fvmFlutterVersion: string | null = null;
  const fvmJsonRaw = await readTextSafe(path.join(projectPath, '.fvm', 'fvm_config.json'));
  if (fvmJsonRaw) {
    try {
      const fvmJson = JSON.parse(fvmJsonRaw);
      if (typeof fvmJson.flutterSdkVersion === 'string') {
        fvmFlutterVersion = fvmJson.flutterSdkVersion;
      }
    } catch {
      // ignore
    }
  }
  if (!fvmFlutterVersion) {
    const fvmrcRaw = await readTextSafe(path.join(projectPath, '.fvmrc'));
    if (fvmrcRaw) {
      try {
        const parsed = JSON.parse(fvmrcRaw);
        if (typeof parsed.flutter === 'string') fvmFlutterVersion = parsed.flutter;
      } catch {
        // YAML or plain text
        const m = fvmrcRaw.match(/flutter:\s*["']?([^"'\s]+)["']?/);
        if (m) fvmFlutterVersion = m[1];
      }
    }
  }

  // .dart_tool/package_config.json -> generatorVersion
  let dartToolGeneratorVersion: string | null = null;
  const pkgConfigRaw = await readTextSafe(path.join(projectPath, '.dart_tool', 'package_config.json'));
  if (pkgConfigRaw) {
    try {
      const pkgConfig = JSON.parse(pkgConfigRaw);
      if (typeof pkgConfig.generatorVersion === 'string') {
        dartToolGeneratorVersion = pkgConfig.generatorVersion;
      }
    } catch {
      // ignore
    }
  }

  // Version & Version Code from pubspec.yaml
  const rawPubspecVersion =
    pubspec.version !== undefined && pubspec.version !== null ? String(pubspec.version) : null;
  const splitVer = parseVersionSplit(rawPubspecVersion);

  // Android parsing
  const androidDir = path.join(projectPath, 'android');
  const androidEnabled = await pathExists(androidDir);
  let gradleVersion: string | null = null;
  let agpVersion: string | null = null;
  let kotlinVersion: string | null = null;
  let javaVersion: string | null = null;
  let compileSdk: string | null = null;
  let minSdk: string | null = null;
  let targetSdk: string | null = null;
  let ndkVersion: string | null = null;
  let localPropertiesFlutterSdk: string | null = null;
  let androidAppName: string | null = null;
  let androidBundleId: string | null = null;
  let androidVersionName: string | null = null;
  let androidVersionCode: string | null = null;

  if (androidEnabled) {
    const [
      localPropsRaw,
      gradleWrapperRaw,
      settingsKtsRaw,
      settingsGroovyRaw,
      rootBuildKtsRaw,
      rootBuildGroovyRaw,
      appBuildKtsRaw,
      appBuildGroovyRaw,
      manifestRaw,
      stringsRaw,
    ] = await Promise.all([
      readTextSafe(path.join(androidDir, 'local.properties')),
      readTextSafe(path.join(androidDir, 'gradle', 'wrapper', 'gradle-wrapper.properties')),
      readTextSafe(path.join(androidDir, 'settings.gradle.kts')),
      readTextSafe(path.join(androidDir, 'settings.gradle')),
      readTextSafe(path.join(androidDir, 'build.gradle.kts')),
      readTextSafe(path.join(androidDir, 'build.gradle')),
      readTextSafe(path.join(androidDir, 'app', 'build.gradle.kts')),
      readTextSafe(path.join(androidDir, 'app', 'build.gradle')),
      readTextSafe(path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml')),
      readTextSafe(path.join(androidDir, 'app', 'src', 'main', 'res', 'values', 'strings.xml')),
    ]);

    if (localPropsRaw) {
      const props = parseProperties(localPropsRaw);
      localPropertiesFlutterSdk = props['flutter.sdk'] ?? null;
      if (props['flutter.versionName']) androidVersionName = props['flutter.versionName'];
      if (props['flutter.versionCode']) androidVersionCode = props['flutter.versionCode'];
    }

    if (gradleWrapperRaw) {
      const props = parseProperties(gradleWrapperRaw);
      const distUrl = props['distributionUrl'];
      if (distUrl) {
        const m = distUrl.match(/gradle-([0-9]+(?:\.[0-9]+)*(?:-[A-Za-z0-9.]+)?)-(?:bin|all)\.zip/);
        if (m) gradleVersion = m[1];
      }
    }

    const settingsText = settingsKtsRaw ?? settingsGroovyRaw ?? '';
    const rootBuildText = rootBuildKtsRaw ?? rootBuildGroovyRaw ?? '';
    const appBuildText = appBuildKtsRaw ?? appBuildGroovyRaw ?? '';

    agpVersion = parseFirstMatch(settingsText + '\n' + rootBuildText, [
      /id\s*\(\s*["']com\.android\.application["']\s*\)\s*version\s*["']([^"']+)["']/,
      /id\s+["']com\.android\.application["']\s+version\s+["']([^"']+)["']/,
      /com\.android\.tools\.build:gradle:([^\s"']+)/,
    ]);

    kotlinVersion = parseFirstMatch(settingsText + '\n' + rootBuildText, [
      /id\s*\(\s*["']org\.jetbrains\.kotlin\.android["']\s*\)\s*version\s*["']([^"']+)["']/,
      /id\s+["']org\.jetbrains\.kotlin\.android["']\s+version\s+["']([^"']+)["']/,
      /ext\.kotlin_version\s*=\s*["']([^"']+)["']/,
      /kotlin_version\s*=\s*["']([^"']+)["']/,
      /org\.jetbrains\.kotlin:kotlin-gradle-plugin:([^\s"']+)/,
    ]);

    if (appBuildText) {
      androidBundleId = parseFirstMatch(appBuildText, [
        /applicationId\s*=\s*["']([^"']+)["']/,
        /applicationId\s+["']([^"']+)["']/,
        /namespace\s*=\s*["']([^"']+)["']/,
        /namespace\s+["']([^"']+)["']/,
      ]);

      compileSdk = parseFirstMatch(appBuildText, [
        /compileSdk\s*=\s*([^\s/\n]+)/,
        /compileSdkVersion\s+([^\s/\n]+)/,
        /compileSdk\s+([^\s/\n]+)/,
      ]);

      minSdk = parseFirstMatch(appBuildText, [
        /minSdk\s*=\s*([^\s/\n]+)/,
        /minSdkVersion\s+([^\s/\n]+)/,
        /minSdk\s+([^\s/\n]+)/,
      ]);

      targetSdk = parseFirstMatch(appBuildText, [
        /targetSdk\s*=\s*(?:maxOf\([^,]+,\s*)?([0-9]+|flutter\.targetSdkVersion)/,
        /targetSdkVersion\s+([^\s/\n]+)/,
        /targetSdk\s+([^\s/\n]+)/,
      ]);

      ndkVersion = parseFirstMatch(appBuildText, [
        /ndkVersion\s*=\s*["']?([^"'\s\n]+)["']?/,
        /ndkVersion\s+["']?([^"'\s\n]+)["']?/,
      ]);

      javaVersion = parseFirstMatch(appBuildText, [
        /JavaVersion\.VERSION_([0-9_]+)/,
        /JvmTarget\.JVM_([0-9_]+)/,
        /jvmTarget\s*=\s*["']([^"']+)["']/,
      ]);
      if (javaVersion) {
        javaVersion = javaVersion.replace(/^1_/, '').replace(/_/g, '.');
      }

      const hardcodedVerCode = parseFirstMatch(appBuildText, [
        /versionCode\s*=\s*([0-9]+)/,
        /versionCode\s+([0-9]+)/,
      ]);
      const hardcodedVerName = parseFirstMatch(appBuildText, [
        /versionName\s*=\s*["']([^"']+)["']/,
        /versionName\s+["']([^"']+)["']/,
      ]);
      if (hardcodedVerCode) androidVersionCode = hardcodedVerCode;
      if (hardcodedVerName) androidVersionName = hardcodedVerName;
    }

    if (manifestRaw) {
      let label = parseAndroidLabel(manifestRaw);
      if (label && label.startsWith('@string/') && stringsRaw) {
        const key = label.slice('@string/'.length);
        const stringsMap = parseAndroidStrings(stringsRaw);
        if (stringsMap[key]) label = stringsMap[key];
      } else if (label && label.includes('${') && appBuildText) {
        const placeholderKey = label.match(/\$\{([^}]+)\}/)?.[1];
        if (placeholderKey) {
          const val = parseFirstMatch(appBuildText, [
            new RegExp(`${placeholderKey}\\s*[:=]\\s*["']([^"']+)["']`),
          ]);
          if (val) label = val;
        }
      }
      androidAppName = label;
    }
  }

  // iOS parsing
  const iosDir = path.join(projectPath, 'ios');
  const iosEnabled = await pathExists(iosDir);
  let iosAppName: string | null = null;
  let iosBundleId: string | null = null;
  let iosDeploymentTarget: string | null = null;

  if (iosEnabled) {
    const [infoPlist, pbxproj, podfile] = await Promise.all([
      readTextSafe(path.join(iosDir, 'Runner', 'Info.plist')),
      readTextSafe(path.join(iosDir, 'Runner.xcodeproj', 'project.pbxproj')),
      readTextSafe(path.join(iosDir, 'Podfile')),
    ]);

    let pbxProductName: string | null = null;
    if (pbxproj) {
      pbxProductName = parseFirstMatch(pbxproj, [/PRODUCT_NAME\s*=\s*["']?([^"';\n]+)["']?;/]);
      iosBundleId = parseFirstMatch(pbxproj, [
        /PRODUCT_BUNDLE_IDENTIFIER\s*=\s*["']?([^"';\n]+)["']?;/,
      ]);
      iosDeploymentTarget = parseFirstMatch(pbxproj, [
        /IPHONEOS_DEPLOYMENT_TARGET\s*=\s*([0-9.]+);/,
      ]);
    }
    if (!iosDeploymentTarget && podfile) {
      iosDeploymentTarget = parseFirstMatch(podfile, [
        /platform\s*:ios\s*,\s*['"]([0-9.]+)['"]/,
      ]);
    }
    if (infoPlist) {
      const displayName = parsePlistValue(infoPlist, 'CFBundleDisplayName');
      const bundleName = parsePlistValue(infoPlist, 'CFBundleName');
      let candidate = displayName || bundleName;
      if (candidate && candidate.includes('$(PRODUCT_NAME)') && pbxProductName) {
        candidate = candidate.replace(/\$\(PRODUCT_NAME\)/g, pbxProductName);
      }
      iosAppName = candidate;
      const plistBundleId = parsePlistValue(infoPlist, 'CFBundleIdentifier');
      if (plistBundleId && !plistBundleId.includes('$(')) {
        iosBundleId = plistBundleId;
      }
    }
  }

  // macOS parsing
  const macosDir = path.join(projectPath, 'macos');
  const macosEnabled = await pathExists(macosDir);
  let macosAppName: string | null = null;
  let macosBundleId: string | null = null;
  let macosDeploymentTarget: string | null = null;

  if (macosEnabled) {
    const [appInfoXcconfig, macPlist, macPbx] = await Promise.all([
      readTextSafe(path.join(macosDir, 'Runner', 'Configs', 'AppInfo.xcconfig')),
      readTextSafe(path.join(macosDir, 'Runner', 'Info.plist')),
      readTextSafe(path.join(macosDir, 'Runner.xcodeproj', 'project.pbxproj')),
    ]);
    if (appInfoXcconfig) {
      macosAppName = parseFirstMatch(appInfoXcconfig, [/^PRODUCT_NAME\s*=\s*(.+)$/m]);
      macosBundleId = parseFirstMatch(appInfoXcconfig, [/^PRODUCT_BUNDLE_IDENTIFIER\s*=\s*(.+)$/m]);
    }
    if (!macosAppName && macPlist) {
      macosAppName =
        parsePlistValue(macPlist, 'CFBundleDisplayName') ||
        parsePlistValue(macPlist, 'CFBundleName');
    }
    if (macPbx) {
      macosDeploymentTarget = parseFirstMatch(macPbx, [
        /MACOSX_DEPLOYMENT_TARGET\s*=\s*([0-9.]+);/,
      ]);
    }
  }

  // Web parsing
  const webDir = path.join(projectPath, 'web');
  const webEnabled = await pathExists(webDir);
  let webAppName: string | null = null;
  if (webEnabled) {
    const [indexHtml, manifestJson] = await Promise.all([
      readTextSafe(path.join(webDir, 'index.html')),
      readTextSafe(path.join(webDir, 'manifest.json')),
    ]);
    if (indexHtml) {
      const titleM = indexHtml.match(/<title>([\s\S]*?)<\/title>/i);
      const appleTitleM = indexHtml.match(
        /<meta[^>]+name=["']apple-mobile-web-app-title["'][^>]+content=["']([^"']+)["']/i
      );
      webAppName = cleanValue(titleM?.[1]) || cleanValue(appleTitleM?.[1]);
    }
    if (!webAppName && manifestJson) {
      try {
        const m = JSON.parse(manifestJson);
        webAppName = cleanValue(m.name) || cleanValue(m.short_name);
      } catch {
        // ignore
      }
    }
  }

  // Windows parsing
  const windowsDir = path.join(projectPath, 'windows');
  const windowsEnabled = await pathExists(windowsDir);
  let windowsAppName: string | null = null;
  if (windowsEnabled) {
    const [mainCpp, runnerRc, winCmake] = await Promise.all([
      readTextSafe(path.join(windowsDir, 'runner', 'main.cpp')),
      readTextSafe(path.join(windowsDir, 'runner', 'Runner.rc')),
      readTextSafe(path.join(windowsDir, 'CMakeLists.txt')),
    ]);
    if (mainCpp) {
      windowsAppName = parseFirstMatch(mainCpp, [/window\.Create\s*\(\s*L"([^"]+)"/]);
    }
    if (!windowsAppName && runnerRc) {
      windowsAppName = parseFirstMatch(runnerRc, [
        /VALUE\s+"ProductName",\s*"([^"]+)"/,
        /VALUE\s+"FileDescription",\s*"([^"]+)"/,
      ]);
    }
    if (!windowsAppName && winCmake) {
      windowsAppName = parseFirstMatch(winCmake, [/set\s*\(\s*BINARY_NAME\s+"([^"]+)"\s*\)/i]);
    }
  }

  // Linux parsing
  const linuxDir = path.join(projectPath, 'linux');
  const linuxEnabled = await pathExists(linuxDir);
  let linuxAppName: string | null = null;
  let linuxAppId: string | null = null;
  if (linuxEnabled) {
    const [myAppCc, myAppCcAlt, linuxCmake] = await Promise.all([
      readTextSafe(path.join(linuxDir, 'runner', 'my_application.cc')),
      readTextSafe(path.join(linuxDir, 'my_application.cc')),
      readTextSafe(path.join(linuxDir, 'CMakeLists.txt')),
    ]);
    const ccText = myAppCc ?? myAppCcAlt ?? '';
    if (ccText) {
      linuxAppName = parseFirstMatch(ccText, [
        /gtk_header_bar_set_title\s*\([^,]+,\s*"([^"]+)"\s*\)/,
        /gtk_window_set_title\s*\([^,]+,\s*"([^"]+)"\s*\)/,
      ]);
    }
    if (linuxCmake) {
      if (!linuxAppName) {
        linuxAppName = parseFirstMatch(linuxCmake, [/set\s*\(\s*BINARY_NAME\s+"([^"]+)"\s*\)/i]);
      }
      linuxAppId = parseFirstMatch(linuxCmake, [/set\s*\(\s*APPLICATION_ID\s+"([^"]+)"\s*\)/i]);
    }
  }

  const platforms: PlatformInfo[] = [];
  const pushPlatform = (
    platform: PlatformKey,
    enabled: boolean,
    appName: string | null,
    bundleId: string | null,
    details: Record<string, string> = {}
  ) => {
    if (!enabled) return;
    platforms.push({ platform, enabled, appName, bundleId, details });
  };

  pushPlatform('android', androidEnabled, androidAppName, androidBundleId, {
    ...(compileSdk ? { compileSdk } : {}),
    ...(minSdk ? { minSdk } : {}),
    ...(targetSdk ? { targetSdk } : {}),
  });
  pushPlatform('ios', iosEnabled, iosAppName, iosBundleId, {
    ...(iosDeploymentTarget ? { deploymentTarget: iosDeploymentTarget } : {}),
  });
  pushPlatform('macos', macosEnabled, macosAppName, macosBundleId, {
    ...(macosDeploymentTarget ? { deploymentTarget: macosDeploymentTarget } : {}),
  });
  pushPlatform('web', webEnabled, webAppName, null, {});
  pushPlatform('windows', windowsEnabled, windowsAppName, null, {});
  pushPlatform('linux', linuxEnabled, linuxAppName, linuxAppId, {});

  // Adjust projectKind if no platforms exist & not explicitly plugin/module -> package
  if (isFlutterProject && platforms.length === 0 && projectKind === 'app') {
    projectKind = 'package';
  }

  const versionName = splitVer.versionName ?? androidVersionName;
  const versionCode = splitVer.versionCode ?? androidVersionCode;
  const appVersion =
    splitVer.appVersion ??
    (versionName ? (versionCode ? `${versionName}+${versionCode}` : versionName) : null);

  const versions: VersionsInfo = {
    appVersion,
    versionName,
    versionCode,
    dartConstraint:
      typeof pubspec.environment?.sdk === 'string' ? pubspec.environment.sdk.trim() : null,
    dartLockConstraint,
    flutterConstraint:
      typeof pubspec.environment?.flutter === 'string' ? pubspec.environment.flutter.trim() : null,
    flutterLockConstraint,
    fvmFlutterVersion,
    metadataFlutterChannel:
      typeof metadata.version?.channel === 'string' ? metadata.version.channel : null,
    metadataFlutterRevision:
      typeof metadata.version?.revision === 'string' ? metadata.version.revision : null,
    dartToolGeneratorVersion,
    localPropertiesFlutterSdk,
    gradleVersion,
    agpVersion,
    kotlinVersion,
    javaVersion,
    compileSdk,
    minSdk,
    targetSdk,
    ndkVersion,
    iosDeploymentTarget,
    macosDeploymentTarget,
  };

  return {
    isFlutterProject,
    packageName,
    description,
    repositoryUrl,
    projectKind,
    dependenciesCount: Object.keys(deps).length,
    devDependenciesCount: Object.keys(devDeps).length,
    transitiveDependenciesCount,
    dependencies,
    platforms,
    versions,
  };
}
