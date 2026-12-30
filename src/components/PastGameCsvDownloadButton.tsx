"use client";
import { Download } from "lucide-react";
import { Action as Button } from "@/components/ui/Court";

interface PastGameCsvDownloadButtonProps {
  csv: string;
  fileName: string;
}

export function PastGameCsvDownloadButton({
  csv,
  fileName,
}: PastGameCsvDownloadButtonProps) {
  const handleDownload = () => {
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <Button
      variant="secondary"
      icon={<Download size={20} aria-hidden />}
      onClick={handleDownload}
    >
      Export event log CSV
    </Button>
  );
}
