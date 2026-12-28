# FigureLab 跨平台預覽版

解壓縮整個資料夾，保留裡面的檔案。Mac 和 Windows 使用同一份編輯器。

## 直接使用

用 Chrome 或 Edge 開啟 `figure-editor.html`，不需安裝 Python，也能離線編輯。按 **⌘O / Ctrl+O** 開啟專案、**⌘S / Ctrl+S** 儲存、**⇧⌘S / Ctrl+Shift+S** 另存新檔。瀏覽器可能要求檔案讀寫授權。不支援直接寫入的瀏覽器會下載副本。

## 安裝成獨立視窗

首次安裝或更新需要 Python 3.8 以上與桌面版 Chrome 或 Edge。

1. Mac 雙擊 `start.command`，Windows 雙擊 `start.cmd`。也可以在解壓縮後的資料夾中開啟終端機，Mac 執行 `python3 serve.py`，Windows 執行 `py -3 serve.py`。
2. 若預設瀏覽器未顯示安裝功能，在 Chrome 或 Edge 開啟 [本機 FigureLab](http://127.0.0.1:47831/)。看到「離線就緒」後，按「安裝 FigureLab」或瀏覽器選單中的安裝選項，依提示完成安裝。
3. 安裝完成可在啟動程式的終端機按 Ctrl+C 關閉。之後從應用程式清單啟動即可離線使用。若瀏覽器清除了網站資料，請重新執行啟動程式。

啟動程式只在這台電腦監聽 `127.0.0.1:47831`，只提供編輯器與安裝檔案。專案由瀏覽器直接讀寫。安裝後能否從檔案總管或 Finder 開啟 `.sloth`，取決於系統與瀏覽器的檔案關聯設定。也可在編輯器裡按「開啟專案」。

## 專案與更新

- 第一次從 Mac 原生版、其他瀏覽器或單檔版移過來，先把工作存成 `.sloth` 再開啟。各環境的自動備份互相獨立，清除網站資料也會移除該環境的自動備份。
- Chrome 和 Edge [原生不支援 TIFF 解碼](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Image_types#tiff_tagged_image_file_format)。含 TIFF 原圖的專案請用 Mac 原生版開啟。新圖可先將 TIFF 轉成無損 PNG 再匯入。匯出 TIFF 不受影響。
- 更新前儲存所有工作，關閉預覽版視窗並停止舊啟動程式。解壓縮新版後重做步驟 1、2。若出現「新版已備妥」，請關閉所有預覽版分頁與視窗後重新開啟。

## 從原始碼打包

在原始碼根目錄執行 `python3 preview/build.py`，得到 `artifacts/FigureLab-Preview.zip`。只有自動驗證需要 Python Playwright 與 Chromium。執行 `python3 -B preview/smoke.py` 可驗證剛產生的 ZIP，可額外指定 `--executable 瀏覽器執行檔路徑`。

測試會解壓縮至臨時資料夾、檢查瀏覽器安裝條件、關閉本機伺服器再離線重開。它模擬作業系統傳入檔案和使用者選擇另存位置，實際在 Chromium 隔離儲存區寫入、讀回及核對兩個合成專案。正式發佈前仍應在 Mac、Windows 分別檢查安裝、檔案關聯及讀寫權限。
