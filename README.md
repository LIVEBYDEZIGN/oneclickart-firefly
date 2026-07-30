# 🔥 Firefly Auto - Content Generator Extension

A powerful Chrome/Firefox browser extension to automate content generation on Adobe Firefly with batch processing, auto-download, and multi-type support for Images, Vectors, Videos, and Audio.

## ✨ Features

### 🎯 Multi-Type Generation Support
- **Image Generation** - Text-to-Image with aspect ratio, style, and content type controls
- **Vector Generation** - SVG creation with complexity and style variations
- **Video Generation** - Text/Image-to-Video with duration and motion controls
- **Audio Generation** - Soundtrack and Speech generation with customizable settings

### 📁 Prompt File Management
- Upload prompts from `.txt` (one per line) or `.csv` files
- Preview and edit prompts inline
- Batch size control for concurrent processing
- Validation for character limits

### 💾 Auto-Download System
- Automatic download detection and triggering
- Custom folder structure: `FireflyAuto/[Type]/YYYY-MM-DD/`
- Smart file naming: `{type}_{prompt-slug}_{timestamp}_{seed}.{ext}`
- Concurrent download management (max 3 simultaneous)
- Retry mechanism for failed downloads

### 📊 Progress & Logging
- Real-time progress tracking with visual progress bar
- Success/Failed counters
- Elapsed time tracking
- Color-coded activity log (success/error/warning/info)
- Export logs to `.txt` file

### ⚙️ Settings & Configuration
- Type-specific generation settings
- Customizable delay between generations
- Auto-download toggle
- Date-based folder organization
- Settings persistence

## 📦 Installation

### Chrome

1. **Download the extension**
   - Clone or download this repository
   - Or download as ZIP and extract

2. **Load in Chrome**
   - Open Chrome and go to `chrome://extensions/`
   - Enable "Developer mode" (top-right toggle)
   - Click "Load unpacked"
   - Select the `fireflyauto` folder
   
3. **Pin the extension**
   - Click the puzzle icon in Chrome toolbar
   - Find "Firefly Auto" and click the pin icon

### Firefox

1. **Temporarily load**
   - Go to `about:debugging#/runtime/this-firefox`
   - Click "Load Temporary Add-on"
   - Select any file in the `fireflyauto` folder

> **Note**: For Firefox, you may need to adjust `manifest.json` for full compatibility (e.g., change `side_panel` to use `sidebar_action`).

## 🚀 Usage

### Basic Workflow

1. **Navigate to Adobe Firefly**
   - Go to [firefly.adobe.com](https://firefly.adobe.com/generate/images)
   - Make sure you're logged in

2. **Open Extension Sidebar**
   - Click the Firefly Auto icon in your browser toolbar
   - The sidebar will appear on the right side

3. **Select Generation Type**
   - Choose your tab: Image, Vector, Video, or Audio

4. **Upload Prompts**
   - Click "Browse File" and select a `.txt` or `.csv` file
   - Or paste/edit prompts directly in the textarea

5. **Configure Settings**
   - Expand Settings panel
   - Adjust type-specific options (aspect ratio, duration, etc.)
   - Set delay between generations

6. **Start Generation**
   - Click "▶️ Start Generation"
   - Monitor progress in real-time
   - Use Pause/Cancel buttons as needed

7. **Check Downloads**
   - Files auto-download to `Downloads/FireflyAuto/[Type]/[Date]/`
   - View activity in the log console

### Prompt File Formats

**TXT Format** (one prompt per line):
```
sunset over mountains
futuristic city skyline
abstract geometric patterns
```

**CSV Format** (first column as prompt):
```csv
Prompt,Category,Notes
sunset over mountains,Nature,For header image
futuristic city skyline,Urban,Background
abstract geometric patterns,Art,Texture
```

## 📐 File Structure

```
fireflyauto/
├── manifest.json                 # Extension configuration
├── background.js                 # Service worker
├── content.js                    # Firefly page automation
├── sidebar/
│   ├── sidebar.html             # Sidebar UI
│   ├── sidebar.css              # Styling
│   └── sidebar.js               # UI controller
├── modules/
│   ├── fileHandler.js           # Prompt file parsing
│   ├── downloadManager.js       # Download orchestration
│   ├── logger.js                # Logging system
│   └── storage.js               # Settings persistence
└── assets/
    └── icons/                    # Extension icons
```

## ⚙️ Configuration

### General Settings
- **Auto-start**: Start generation when page loads
- **Delay Between**: Seconds between each generation (default: 3s)
- **Batch Size**: Number of concurrent generations (default: 1)

### Download Settings
- **Base Folder**: Root download folder (default: `FireflyAuto`)
- **Date Folders**: Create YYYY-MM-DD subfolders (enabled by default)
- **Auto-download**: Automatically download generated assets (enabled by default)

### Type-Specific Settings

**Image**
- Aspect Ratio: 1:1, 16:9, 9:16, 4:3, 3:4
- Style: Auto, Photo, Art, Graphic
- Content Type: Auto, Photo, Art

**Vector**
- Complexity: Simple, Medium, Detailed
- Format: SVG

**Video**
- Duration: 2s, 5s, 10s
- Motion Intensity: Low, Medium, High

**Audio**
- Type: Soundtrack, Speech
- Duration: 15s, 30s, 60s
- Format: MP3, WAV

## 🐛 Troubleshooting

### Extension Not Loading
- Ensure you're using Chrome/Edge (version 88+) or Firefox (version 109+)
- Check for manifest errors in `chrome://extensions/`
- Reload the extension after code changes

### Prompts Not Injecting
- Verify you're on `firefly.adobe.com`
- Adobe may have updated their UI - check console for DOM errors
- Try refreshing the Firefly page
- Check if you're logged into Adobe

### Downloads Not Starting
- Grant downloads permission when prompted
- Check Chrome download settings (`chrome://settings/downloads`)
- Verify the asset URL was detected (check logs)

### Generation Timeout
- Adobe Firefly may be slow - increase timeout in `content.js`
- Check your internet connection
- Verify Adobe account has remaining generation quota

## 🔧 Development

### Testing Locally
```bash
# No build step required - pure JavaScript

# Load in Chrome for testing
1. chrome://extensions/
2. Load unpacked -> select fireflyauto folder

# Check console for errors
3. Inspect extension background page
4. Inspect Firefly page for content script logs
```

### Debugging
- **Background logs**: `chrome://extensions/` → "Inspect views: background page"
- **Content script logs**: Right-click Firefly page → "Inspect" → Console tab
- **Sidebar logs**: Right-click sidebar → "Inspect"

## ⚠️ Known Limitations

- **Adobe UI Dependency**: Extension relies on Adobe Firefly's DOM structure, which may change
- **No Authentication**: Cannot bypass Adobe login - you must be signed in
- **Rate Limits**: Subject to Adobe's generation quotas and rate limits
- **Download Paths**: Downloads relative to browser's default download folder (no absolute path selection in Manifest V3)
- **Shadow DOM**: Some Firefly UI elements use Shadow DOM - detection may fail on updates

## 📄 License

This project is for educational and personal use only. Adobe Firefly is a trademark of Adobe Inc.

## 🤝 Contributing

This is an automation tool for personal use. Use responsibly and respect Adobe's terms of service.

## ⚡ Tips

- **Start Small**: Test with 2-3 prompts before running large batches
- **Monitor Quota**: Check your Adobe Firefly generation credits
- **Stable Connection**: Ensure stable internet during batch generation
- **Pause/Resume**: Use pause if you need to adjust settings mid-batch
- **Log Review**: Check logs if downloads fail - URLs may not be detected correctly

---

**Version**: 1.0.0  
**Last Updated**: 2025-11-23  
**Author**: Firefly Auto Development Team
