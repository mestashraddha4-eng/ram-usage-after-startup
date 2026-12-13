RAM USAGE AFTER STARTUP - PROJECT SETUP
=======================================

PROJECT FEATURES
- Actual system RAM and CPU monitoring from your laptop.
- Running process list with per-process RAM and CPU.
- Individual application RAM history graph.
- Overall RAM and CPU history graph.
- SQLite database stores measurements every 5 seconds.
- Startup simulation based on the values in your PPT.

REQUIREMENTS
1. Python 3.10 or newer
2. Visual Studio Code.
3. Internet connection for Chart.js CDN and Google Fonts (the monitoring API itself is local)

FOLDER STRUCTURE
ram_usage_after_startup/
  backend/
    main.py
    requirements.txt
  frontend/
    index.html
    style.css
    script.js
  README.txt

HOW TO RUN IN WINDOWS / VS CODE
1. Extract the ZIP file.
2. Open the folder "ram_usage_after_startup" in VS Code.
3. Open Terminal > New Terminal.
4. Change directory into backend:
      cd backend
5. Create a virtual environment (recommended):
      py -m venv venv
6. Activate it in PowerShell:
      .\venv\Scripts\Activate.ps1
   If PowerShell blocks activation, use Command Prompt terminal and run:
      venv\Scripts\activate.bat
   Or continue without activating the virtual environment.
7. Install the packages:
      py -m pip install -r requirements.txt
8. Start the server:
      py -m uvicorn main:app --reload
9. Open this address in your browser:
      http://127.0.0.1:8000

IMPORTANT
- Run the uvicorn command while your terminal is inside the backend folder.
- The SQLite database ram_monitor.db is created automatically inside backend.
- Keep the terminal/server running while using the website.
- The first few application-history samples may take 5-10 seconds to appear.
- Some Windows processes may not show details because Windows restricts access. Run VS Code as administrator only if you understand and need elevated access; normal mode is sufficient for this project.
- RAM figures in the startup simulation are illustrative PPT values. Actual readings are collected separately from your computer.
- Application monitoring identifies operating-system processes. One application can have multiple processes, and process IDs can change after restarting an application.
- The database stores recent history and automatically removes records older than 7 days.
- Chart.js is loaded from a CDN, so charts need an internet connection.
