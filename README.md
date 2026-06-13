# YOLO Web Annotation Tool

A lightweight, premium, zero-dependency web-based interactive annotation tool designed to create clean YOLO datasets for machine learning. The tool runs on a built-in Python web server and provides a modern dark-themed glassmorphism interface in the browser to draw, resize, zoom, pan, and finalize training labels.

---

## Key Features

- **Zero Python Dependencies**: Runs entirely on the Python standard library (no `pip install` required).
- **Dynamic Local Folder Picker**: Browse and select any folder containing images natively on your host computer.
- **Portable Sibling Dataset Output**: Generates a clean `dataset/` directory directly next to your active image folder containing:
  - `dataset/images/`: Images that are part of the dataset.
  - `dataset/labels/`: YOLO format `.txt` label files.
  - `dataset/classes.txt`: The text file containing class names.
- **Negative Sampling ("Finish Annotation" Workflow)**:
  - Allows you to only save active bounding boxes during your annotation session.
  - Clicking **Finish Annotation** scans the directory, writes empty (`0-byte`) `.txt` files for all remaining unannotated images, and copies them to the dataset. This trains the model to recognize OK/background images (e.g., images with no defects or pinholes).
- **Advanced Canvas Interactivity**:
  - Drag-and-click to create bounding boxes.
  - 8-point interactive resize handles on selected boxes.
  - Continuous **crosshair guide lines** following the cursor for pixel-level alignment.
  - Smooth zooming (mouse scroll wheel) and panning (hold `Space` + drag, middle-click + drag, or right-click + drag).
- **Session Persistence**: Saves your active folder path and current image location in `localStorage`. If you close the application or restart the server, you will resume exactly where you left off.
- **Natural Numeric Sorting**: Sorts images logically (e.g., `image_3` comes before `image_10` instead of alphabetically).
- **Interactive UI Panel**:
  - Tab filters (All, Pending, Completed) and search query bar for images.
  - In-app class manager (add classes, delete classes down to 0, auto-assign unique colors).
  - List of active bounding boxes on the current image.
  - UI Prev/Next navigation buttons and active image counter (e.g. `Image 5 of 3224`).

---

## Folder Structure

The project layout under `annotation_tool/` is structured as follows:

```
annotation_tool/
├── annotation_server.py   # Python HTTP Server & REST API endpoints
├── README.md              # Documentation
├── templates/
│   └── index.html         # HTML5 layout & UI Structure
└── static/
    ├── app.js             # Canvas drawing, hotkeys, & REST client logic
    └── style.css          # Glassmorphic premium dark-theme styles
```

---

## Prerequisites

- **Python 3.6 or higher**
- A modern web browser (Chrome, Edge, Firefox, or Safari)

---

## How to Run

1. Open your terminal or Command Prompt.
2. Navigate to the `annotation_tool` directory:
   ```bash
   cd annotation_tool
   ```
3. Start the annotation server:
   ```bash
   python annotation_server.py --port 8000
   ```
   *(Optional)* If you want to specify an initial folder to load on startup, use the `--dir` argument:
   ```bash
   python annotation_server.py --port 8000 --dir "C:\path\to\your\images"
   ```
4. Open your web browser and go to:
   **[http://localhost:8000](http://localhost:8000)**

---

## Usage Guide

1. **Load Folder**: Click the **Browse** button in the sidebar, choose a local folder containing your images, and click **Load**.
2. **Manage Classes**:
   - Add new classes in the right-hand panel (e.g., `pinhole`, `scratch`, `crack`).
   - You can click the `×` button to delete classes you no longer need.
3. **Draw Boxes**:
   - Select a class from the list.
   - Click and drag on the canvas to draw a bounding box around the defect.
   - Click on any box to select it. Drag the handles to resize, or drag the center body to reposition.
   - Click **Save Annotations** (or let **Auto-save on switch** save automatically when navigating).
4. **Navigate**: Use the **Back** and **Next** buttons in the workspace header, the sidebar list, or keyboard shortcuts.
5. **Finalize Dataset**: When you are done annotating, click the **Finish Annotation** button in the right sidebar. This copies all remaining unannotated images as negative background samples (with empty `.txt` labels) to make your dataset ready for YOLO training.

---

## Keyboard Shortcuts

The tool supports several keyboard shortcuts to speed up your annotation workflow:

| Key | Action |
| --- | --- |
| `A` or `← Arrow` | Go to previous image |
| `D` or `→ Arrow` | Go to next image |
| `1` - `9` | Select class index 1 to 9 (updates selected box class if one is active) |
| `0` | Select class index 10 |
| `Space` (Hold) + Drag | Temporarily switch to pan mode |
| `Delete` or `Backspace` | Delete currently selected bounding box |
| `Escape` | Deselect current bounding box |
| `Ctrl + S` | Save current image annotations |
| `Mouse Scroll Wheel` | Zoom in / Zoom out (centered on cursor) |
| `Right / Middle Click + Drag` | Pan across the image |
