' LoomTrain Silent Windows Launcher (double-click without black console window)
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
batPath = scriptDir & "\LoomTrain.bat"
shell.Run """" & batPath & """", 0, False
