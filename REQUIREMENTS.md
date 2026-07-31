# 必要バージョン一覧（Requirements）

Link U（Expo / React Native アプリ）を動かすために必要な環境とライブラリのバージョンです。
Python の `requirements.txt` にあたるもので、npm パッケージの正は [package.json](package.json) です。

---

## 1. 開発ツール（実行環境）

| ツール | 必要バージョン | 備考 |
|---|---|---|
| **Node.js** | `>= 20 LTS`（推奨 20 または 22） | 検証環境は v22.17.0 |
| **npm** | `>= 10` | Node に同梱。検証環境は 10.9.2 |
| **Expo SDK** | `54`（`~54.0.33`） | `npx expo` で実行。グローバルインストール不要 |
| **Watchman**（任意） | 最新 | macOS でのファイル監視を安定化（推奨） |

### iOS で動かす場合（macOS）
| ツール | 必要バージョン | 備考 |
|---|---|---|
| **Xcode** | `>= 16` | iOS シミュレータ用 |
| **iOS Simulator** | iOS 17 以上のランタイム | Xcode に同梱 |
| **Expo Go** | SDK 54 対応版 | 実機/シミュレータでの確認用 |

### Android で動かす場合
| ツール | 必要バージョン | 備考 |
|---|---|---|
| **Android Studio** | 最新 | エミュレータ・SDK 管理 |
| **JDK** | `17` | React Native 0.81 の要件 |
| **Expo Go** | SDK 54 対応版 | 実機/エミュレータでの確認用 |

> クラウド（Firebase）は [firebaseConfig.js](firebaseConfig.js) に設定済みのため、追加のインストールは不要です。

---

## 2. 主要ライブラリ（dependencies）

| パッケージ | バージョン | 役割 |
|---|---|---|
| expo | ~54.0.33 | フレームワーク基盤 |
| expo-router | ~6.0.23 | ファイルベースの画面遷移 |
| react | 19.1.0 | UI ライブラリ |
| react-dom | 19.1.0 | Web レンダリング |
| react-native | 0.81.5 | ネイティブ描画基盤 |
| react-native-reanimated | ~4.1.1 | スワイプアニメーション |
| react-native-gesture-handler | ~2.28.0 | ジェスチャー検知 |
| react-native-worklets | 0.5.1 | Reanimated 実行基盤 |
| react-native-safe-area-context | ~5.6.0 | セーフエリア |
| react-native-screens | ~4.16.0 | 画面管理 |
| react-native-web | ~0.21.0 | Web 対応 |
| firebase | ^12.12.1 | 認証・DB・Storage・通知 |
| @react-navigation/native | ^7.1.8 | ナビゲーション基盤 |
| @react-navigation/bottom-tabs | ^7.4.0 | タブ UI |
| @react-navigation/elements | ^2.6.3 | ナビゲーション部品 |
| @expo/vector-icons | ^15.0.3 | アイコン |
| expo-location | ~19.0.8 | GPS（近くの人） |
| expo-notifications | ~0.32.17 | プッシュ／ローカル通知 |
| expo-image-picker | ~17.0.11 | 写真選択 |
| expo-image-manipulator | ~14.0.8 | 画像リサイズ・圧縮 |
| expo-image | ~3.0.11 | 画像表示 |
| expo-device | ~8.0.10 | 実機判定 |
| expo-haptics | ~15.0.8 | 触覚フィードバック |
| expo-constants | ~18.0.13 | 定数・環境情報 |
| expo-font | ~14.0.11 | フォント |
| expo-linking | ~8.0.11 | ディープリンク |
| expo-splash-screen | ~31.0.13 | スプラッシュ |
| expo-status-bar | ~3.0.9 | ステータスバー |
| expo-symbols | ~1.0.8 | SF Symbols |
| expo-system-ui | ~6.0.9 | システム UI |
| expo-web-browser | ~15.0.10 | ブラウザ起動 |

## 3. 開発用（devDependencies）

| パッケージ | バージョン | 役割 |
|---|---|---|
| typescript | ~5.9.2 | 型付き JavaScript |
| eslint | ^9.25.0 | コード品質チェック |
| eslint-config-expo | ~10.0.0 | Expo 向け ESLint 設定 |
| @types/react | ~19.1.0 | React の型定義 |

---

## 4. セットアップ手順

```bash
# 1. 依存関係をインストール（初回のみ）
npm install

# 2. 開発サーバーを起動
npx expo start

# iOS シミュレータで開く場合
npx expo start --ios

# Android エミュレータで開く場合
npx expo start --android

# Web ブラウザで開く場合
npx expo start --web
```

> バージョンを package.json と揃えて確実に再現したい場合は、`npm install` の代わりに
> `npm ci`（package-lock.json どおりに厳密インストール）を使ってください。
