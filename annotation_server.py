import os
import json
import urllib.parse
import http.server
import socketserver
import mimetypes
import argparse
import re
import shutil

def natural_sort_key(s):
    return [int(text) if text.isdigit() else text.lower() for text in re.split(r'(\d+)', s)]

# Global state
CURRENT_DIR = ""
DEFAULT_DIR = ""

def get_dataset_layout(directory):
    if not directory:
        return "", "", "", ""
    
    directory = os.path.abspath(directory)
    
    # 1. Source images folder (can be directory/images or directory)
    src_images_sub = os.path.join(directory, "images")
    if os.path.exists(src_images_sub) and os.path.isdir(src_images_sub):
        src_img_dir = src_images_sub
        base_folder = directory # split_images
    else:
        src_img_dir = directory
        # If the directory name itself is "images" (case-insensitive), the base folder is its parent
        if os.path.basename(directory).lower() == "images":
            base_folder = os.path.dirname(directory) # split_images
        else:
            base_folder = directory # split_images

    # 2. Target dataset folder (always sibling to base_folder)
    parent_dir = os.path.dirname(base_folder)
    dataset_dir = os.path.join(parent_dir, "dataset")
    tgt_img_dir = os.path.join(dataset_dir, "images")
    tgt_lbl_dir = os.path.join(dataset_dir, "labels")
    
    return src_img_dir, dataset_dir, tgt_img_dir, tgt_lbl_dir

def migrate_to_sibling_dataset(directory):
    if not directory or not os.path.exists(directory) or not os.path.isdir(directory):
        return

    src_img_dir, dataset_dir, tgt_img_dir, tgt_lbl_dir = get_dataset_layout(directory)
    
    # Create target dataset subfolders
    os.makedirs(tgt_img_dir, exist_ok=True)
    os.makedirs(tgt_lbl_dir, exist_ok=True)

    # 1. Clean and merge accidental dataset subfolders inside selected folders (e.g. split_images/dataset)
    accidental_dataset = os.path.join(directory, "dataset")
    if os.path.exists(accidental_dataset) and os.path.isdir(accidental_dataset) and os.path.abspath(accidental_dataset) != os.path.abspath(dataset_dir):
        print(f"Found accidental dataset folder at: {accidental_dataset}. Merging files to main dataset...")
        
        acc_images = os.path.join(accidental_dataset, "images")
        acc_labels = os.path.join(accidental_dataset, "labels")
        
        # Merge labels
        if os.path.exists(acc_labels) and os.path.isdir(acc_labels):
            for f in os.listdir(acc_labels):
                src_f = os.path.join(acc_labels, f)
                tgt_f = os.path.join(tgt_lbl_dir, f)
                if not os.path.exists(tgt_f):
                    try:
                        os.rename(src_f, tgt_f)
                    except Exception as e:
                        print(f"Error moving label {f} to main dataset: {e}")
            try:
                if not os.listdir(acc_labels):
                    os.rmdir(acc_labels)
            except Exception as e:
                print(f"Error cleaning accidental labels dir: {e}")
                
        # Merge images
        if os.path.exists(acc_images) and os.path.isdir(acc_images):
            for f in os.listdir(acc_images):
                src_f = os.path.join(acc_images, f)
                tgt_f = os.path.join(tgt_img_dir, f)
                if not os.path.exists(tgt_f):
                    try:
                        os.rename(src_f, tgt_f)
                    except Exception as e:
                        print(f"Error moving image {f} to main dataset: {e}")
            try:
                if not os.listdir(acc_images):
                    os.rmdir(acc_images)
            except Exception as e:
                print(f"Error cleaning accidental images dir: {e}")
                
        # Clean classes.txt in accidental dataset
        acc_classes = os.path.join(accidental_dataset, "classes.txt")
        if os.path.exists(acc_classes):
            try:
                os.remove(acc_classes)
            except Exception as e:
                print(f"Error removing accidental classes file: {e}")
                
        try:
            if not os.listdir(accidental_dataset):
                os.rmdir(accidental_dataset)
                print(f"Successfully cleaned up accidental dataset folder: {accidental_dataset}")
        except Exception as e:
            print(f"Error deleting accidental dataset folder: {e}")

    # 2. Check if we have split_images/labels (representing the old structured format)
    old_labels_dir = os.path.join(directory, "labels")
    if os.path.exists(old_labels_dir) and os.path.isdir(old_labels_dir):
        # Migrate all .txt files from split_images/labels to dataset/labels
        # and copy corresponding images from split_images/images to dataset/images
        try:
            files = os.listdir(old_labels_dir)
        except Exception as e:
            print(f"Error listing old labels dir: {e}")
            files = []

        # Supported image extensions
        valid_extensions = ('.png', '.jpg', '.jpeg', '.bmp', '.tiff', '.webp', '.PNG', '.JPG', '.JPEG')

        for f in files:
            if f.endswith(".txt") and f != "classes.txt":
                src_txt_path = os.path.join(old_labels_dir, f)
                tgt_txt_path = os.path.join(tgt_lbl_dir, f)

                # Only migrate if target label doesn't exist yet
                if not os.path.exists(tgt_txt_path):
                    # Find matching image in src_img_dir
                    name_no_ext, _ = os.path.splitext(f)
                    img_file = None
                    for ext in valid_extensions:
                        candidate = f"{name_no_ext}{ext}"
                        if os.path.exists(os.path.join(src_img_dir, candidate)):
                            img_file = candidate
                            break

                    try:
                        # Move txt label file
                        os.rename(src_txt_path, tgt_txt_path)
                        
                        # Copy image file if found
                        if img_file:
                            src_img_path = os.path.join(src_img_dir, img_file)
                            tgt_img_path = os.path.join(tgt_img_dir, img_file)
                            shutil.copy2(src_img_path, tgt_img_path)
                            print(f"Migrated image and label for: {img_file}")
                    except Exception as e:
                        print(f"Error migrating {f}: {e}")

        # Try to clean up old labels folder if empty
        try:
            if not os.listdir(old_labels_dir):
                os.rmdir(old_labels_dir)
                print(f"Removed old empty labels directory: {old_labels_dir}")
        except Exception as e:
            print(f"Error deleting old labels dir: {e}")

    # Copy classes.txt to dataset/classes.txt
    src_classes = os.path.join(directory, "classes.txt")
    tgt_classes = os.path.join(dataset_dir, "classes.txt")
    if os.path.exists(src_classes):
        try:
            shutil.copy2(src_classes, tgt_classes)
        except Exception as e:
            print(f"Error copying classes.txt to dataset: {e}")

class AnnotationRequestHandler(http.server.BaseHTTPRequestHandler):
    def end_headers(self):
        # Allow cross-origin requests just in case, though they are on the same origin
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        global CURRENT_DIR
        parsed_url = urllib.parse.urlparse(self.path)
        path = parsed_url.path
        query = urllib.parse.parse_qs(parsed_url.query)

        # Serve UI Index
        if path == "/" or path == "/index.html":
            self.serve_file(os.path.join("templates", "index.html"), "text/html")
            return

        # Serve static assets
        if path.startswith("/static/"):
            # Sanitize path to prevent directory traversal
            relative_path = path.lstrip("/")
            self.serve_file(relative_path)
            return

        # API: Browse directory
        if path == "/api/browse_dir":
            selected_path = None
            try:
                import tkinter as tk
                from tkinter import filedialog
                
                root = tk.Tk()
                root.withdraw()
                root.attributes("-topmost", True)
                
                initial = CURRENT_DIR if CURRENT_DIR and os.path.exists(CURRENT_DIR) else os.getcwd()
                selected_path = filedialog.askdirectory(
                    initialdir=initial,
                    title="Select Active Workspace Folder"
                )
                root.destroy()
            except Exception as e:
                print(f"Error opening native folder dialog: {e}")
                self.send_json({"error": str(e)}, status=500)
                return
            
            self.send_json({"path": selected_path})
            return

        # API: Get current classes
        if path == "/api/classes":
            classes_path = os.path.join(CURRENT_DIR, "classes.txt") if CURRENT_DIR else "classes.txt"
            classes = []
            if os.path.exists(classes_path):
                try:
                    with open(classes_path, "r", encoding="utf-8") as f:
                        classes = [line.strip() for line in f if line.strip()]
                except Exception as e:
                    print(f"Error reading classes.txt: {e}")
            self.send_json(classes)
            return

        # API: Get list of images
        if path == "/api/images":
            if not CURRENT_DIR or not os.path.exists(CURRENT_DIR):
                self.send_json({"error": "No directory selected", "images": [], "current_dir": CURRENT_DIR})
                return

            img_dir, _, _, lbl_dir = get_dataset_layout(CURRENT_DIR)
            valid_extensions = ('.png', '.jpg', '.jpeg', '.bmp', '.tiff', '.webp', '.PNG', '.JPG', '.JPEG')
            try:
                files = os.listdir(img_dir)
                images = []
                for f in files:
                    if f.endswith(valid_extensions):
                        # Check if corresponding .txt annotation file exists in labels folder
                        name_no_ext, _ = os.path.splitext(f)
                        txt_file = os.path.join(lbl_dir, f"{name_no_ext}.txt")
                        annotated = os.path.exists(txt_file) and os.path.getsize(txt_file) > 0
                        images.append({"name": f, "annotated": annotated})
                
                # Sort naturally (so right_crop_3.png is before right_crop_10.png)
                images.sort(key=lambda x: natural_sort_key(x["name"]))
                self.send_json({"images": images, "current_dir": os.path.abspath(CURRENT_DIR)})
            except Exception as e:
                self.send_json({"error": str(e), "images": [], "current_dir": CURRENT_DIR}, status=500)
            return

        # API: Serve active image file
        if path == "/api/image":
            image_name = query.get("name", [None])[0]
            if not image_name or not CURRENT_DIR:
                self.send_error(400, "Missing image name or directory")
                return

            safe_name = os.path.basename(image_name)
            img_dir, _, _, _ = get_dataset_layout(CURRENT_DIR)
            img_path = os.path.join(img_dir, safe_name)
            if not os.path.exists(img_path):
                self.send_error(404, "Image not found")
                return

            mime_type, _ = mimetypes.guess_type(img_path)
            self.serve_file(img_path, mime_type)
            return

        # API: Get annotations for an image (loads .txt file in YOLO format)
        if path == "/api/annotations":
            image_name = query.get("name", [None])[0]
            if not image_name or not CURRENT_DIR:
                self.send_json([])
                return

            safe_name = os.path.basename(image_name)
            name_no_ext, _ = os.path.splitext(safe_name)
            _, _, _, lbl_dir = get_dataset_layout(CURRENT_DIR)
            txt_path = os.path.join(lbl_dir, f"{name_no_ext}.txt")

            annotations = []
            if os.path.exists(txt_path):
                try:
                    with open(txt_path, "r") as f:
                        for line in f:
                            parts = line.strip().split()
                            if len(parts) >= 5:
                                # YOLO format: class_id x_center y_center width height
                                class_id = int(parts[0])
                                x = float(parts[1])
                                y = float(parts[2])
                                w = float(parts[3])
                                h = float(parts[4])
                                annotations.append({
                                    "class_id": class_id,
                                    "x": x,
                                    "y": y,
                                    "w": w,
                                    "h": h
                                })
                except Exception as e:
                    print(f"Error parsing annotations file {txt_path}: {e}")

            self.send_json(annotations)
            return

        # Default: Not Found
        self.send_error(404, "Not Found")

    def do_POST(self):
        global CURRENT_DIR
        parsed_url = urllib.parse.urlparse(self.path)
        path = parsed_url.path

        # Read POST body
        content_length = int(self.headers.get('Content-Length', 0))
        body = self.rfile.read(content_length).decode('utf-8') if content_length > 0 else ""

        # API: Select directory
        if path == "/api/select_dir":
            try:
                data = json.loads(body)
                target_path = data.get("path", "").strip()
                if not target_path:
                    self.send_json({"error": "Directory path is required"}, status=400)
                    return

                # Check if path is relative, make absolute relative to the script run directory
                if not os.path.isabs(target_path):
                    target_path = os.path.abspath(os.path.join(os.getcwd(), "..", target_path))

                if os.path.exists(target_path) and os.path.isdir(target_path):
                    CURRENT_DIR = target_path
                    migrate_to_sibling_dataset(CURRENT_DIR)
                    self.send_json({"success": True, "dir": os.path.abspath(CURRENT_DIR)})
                else:
                    self.send_json({"error": f"Path '{target_path}' is not a valid directory"}, status=400)
            except Exception as e:
                self.send_json({"error": str(e)}, status=500)
            return

        # API: Save classes
        if path == "/api/classes":
            try:
                data = json.loads(body)
                classes = data.get("classes", [])
                classes_path = os.path.join(CURRENT_DIR, "classes.txt") if CURRENT_DIR else "classes.txt"
                
                with open(classes_path, "w", encoding="utf-8") as f:
                    for c in classes:
                        f.write(f"{c.strip()}\n")
                
                # Copy classes.txt to dataset if it exists
                _, dataset_dir, _, _ = get_dataset_layout(CURRENT_DIR)
                if dataset_dir:
                    os.makedirs(dataset_dir, exist_ok=True)
                    shutil.copy2(classes_path, os.path.join(dataset_dir, "classes.txt"))

                self.send_json({"success": True})
            except Exception as e:
                self.send_json({"error": str(e)}, status=500)
            return

        # API: Save annotations for an image (writes to .txt file in YOLO format)
        if path == "/api/annotations":
            try:
                data = json.loads(body)
                image_name = data.get("name", "")
                annotations = data.get("annotations", [])

                if not image_name or not CURRENT_DIR:
                    self.send_json({"error": "Image name and active directory required"}, status=400)
                    return

                src_img_dir, dataset_dir, tgt_img_dir, tgt_lbl_dir = get_dataset_layout(CURRENT_DIR)
                
                os.makedirs(tgt_img_dir, exist_ok=True)
                os.makedirs(tgt_lbl_dir, exist_ok=True)

                safe_name = os.path.basename(image_name)
                name_no_ext, _ = os.path.splitext(safe_name)
                txt_path = os.path.join(tgt_lbl_dir, f"{name_no_ext}.txt")
                tgt_img_path = os.path.join(tgt_img_dir, safe_name)
                src_img_path = os.path.join(src_img_dir, safe_name)

                # Ensure classes.txt is copied to dataset
                src_classes = os.path.join(CURRENT_DIR, "classes.txt")
                tgt_classes = os.path.join(dataset_dir, "classes.txt")
                if os.path.exists(src_classes):
                    shutil.copy2(src_classes, tgt_classes)

                if not annotations:
                    # If empty, delete from dataset to avoid negative sampling without labels
                    if os.path.exists(txt_path):
                        os.remove(txt_path)
                    if os.path.exists(tgt_img_path):
                        os.remove(tgt_img_path)
                else:
                    # Save labels file
                    with open(txt_path, "w") as f:
                        for ann in annotations:
                            # YOLO: class_id x_center y_center width height
                            f.write(f"{ann['class_id']} {ann['x']:.6f} {ann['y']:.6f} {ann['w']:.6f} {ann['h']:.6f}\n")
                    
                    # Copy the annotated image file to dataset/images
                    if os.path.exists(src_img_path):
                        shutil.copy2(src_img_path, tgt_img_path)

                self.send_json({"success": True})
            except Exception as e:
                self.send_json({"error": str(e)}, status=500)
            return

        # API: Finish dataset (copies all remaining unannotated images as negative samples)
        if path == "/api/finish_dataset":
            try:
                if not CURRENT_DIR:
                    self.send_json({"error": "No active directory selected"}, status=400)
                    return

                src_img_dir, dataset_dir, tgt_img_dir, tgt_lbl_dir = get_dataset_layout(CURRENT_DIR)
                
                os.makedirs(tgt_img_dir, exist_ok=True)
                os.makedirs(tgt_lbl_dir, exist_ok=True)

                valid_extensions = ('.png', '.jpg', '.jpeg', '.bmp', '.tiff', '.webp', '.PNG', '.JPG', '.JPEG')
                copied_count = 0

                # Ensure classes.txt is copied to dataset
                src_classes = os.path.join(CURRENT_DIR, "classes.txt")
                tgt_classes = os.path.join(dataset_dir, "classes.txt")
                if os.path.exists(src_classes):
                    shutil.copy2(src_classes, tgt_classes)

                for f in os.listdir(src_img_dir):
                    if f.endswith(valid_extensions):
                        f_name_no_ext, _ = os.path.splitext(f)
                        txt_path = os.path.join(tgt_lbl_dir, f"{f_name_no_ext}.txt")
                        tgt_img_path = os.path.join(tgt_img_dir, f)
                        src_img_path = os.path.join(src_img_dir, f)

                        # If target label file does not exist, it's an unannotated image
                        if not os.path.exists(txt_path):
                            # Create empty label file
                            with open(txt_path, "w") as empty_f:
                                pass
                            
                            # Copy image file to dataset/images if not already there
                            if os.path.exists(src_img_path) and not os.path.exists(tgt_img_path):
                                shutil.copy2(src_img_path, tgt_img_path)
                            copied_count += 1

                self.send_json({"success": True, "copied": copied_count})
            except Exception as e:
                self.send_json({"error": str(e)}, status=500)
            return

        # Default: Not Found
        self.send_error(404, "Not Found")

    def serve_file(self, file_path, content_type=None):
        # Guard against reading files outside the workspace (optional, but let's resolve path)
        script_dir = os.path.dirname(os.path.abspath(__file__))
        abs_file_path = os.path.abspath(file_path)
        
        # Check if the file exists
        if not os.path.exists(abs_file_path):
            self.send_error(404, f"File not found: {file_path}")
            return

        # Guess content type if not provided
        if not content_type:
            content_type, _ = mimetypes.guess_type(abs_file_path)
            if not content_type:
                content_type = "application/octet-stream"

        try:
            with open(abs_file_path, "rb") as f:
                content = f.read()
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", len(content))
            self.end_headers()
            self.wfile.write(content)
        except Exception as e:
            self.send_error(500, f"Internal Server Error: {e}")

    def send_json(self, data, status=200):
        try:
            content = json.dumps(data).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", len(content))
            self.end_headers()
            self.wfile.write(content)
        except Exception as e:
            self.send_error(500, f"Error serializing JSON: {e}")

def main():
    global CURRENT_DIR
    parser = argparse.ArgumentParser(description="Start the local YOLO annotation server.")
    parser.add_argument("--dir", type=str, default=DEFAULT_DIR, help="Initial folder containing images")
    parser.add_argument("--port", type=int, default=8000, help="Server port (default: 8000)")
    args = parser.parse_args()

    # Only resolve if a dir was explicitly passed via CLI argument
    if args.dir:
        init_dir = args.dir
        if not os.path.isabs(init_dir):
            workspace_dir = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
            init_dir = os.path.abspath(os.path.join(workspace_dir, init_dir))
        
        if os.path.exists(init_dir) and os.path.isdir(init_dir):
            CURRENT_DIR = init_dir
            migrate_to_sibling_dataset(CURRENT_DIR)
            print(f"Setting initial directory to: {CURRENT_DIR}")
        else:
            print(f"Warning: Directory '{init_dir}' not found.")
    else:
        print("Starting server with no initial folder selected. Please use Browse in the UI.")

    os.chdir(os.path.dirname(os.path.abspath(__file__)))

    server_address = ("", args.port)
    # Allow port reuse
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(server_address, AnnotationRequestHandler) as httpd:
        print(f"Server successfully started at http://localhost:{args.port}/")
        print("Press Ctrl+C to stop the server.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nShutting down server...")

if __name__ == "__main__":
    main()
