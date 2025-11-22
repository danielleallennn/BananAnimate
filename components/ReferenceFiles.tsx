/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React from 'react';
import { XCircleIcon, FileIcon } from './icons';

export interface ReferenceFile {
  id: string;
  name: string;
  type: string;
  dataUrl: string;
  size: number;
}

interface ReferenceFilesProps {
  files: ReferenceFile[];
  onRemove: (id: string) => void;
  onUpload: () => void;
}

const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const ReferenceFiles: React.FC<ReferenceFilesProps> = ({ files, onRemove, onUpload }) => {
  const renderFilePreview = (file: ReferenceFile) => {
    if (file.type.startsWith('image/')) {
      return (
        <img
          src={file.dataUrl}
          alt={file.name}
          className="w-full h-full object-cover"
        />
      );
    } else if (file.type === 'application/pdf') {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center bg-red-900/20 p-2">
          <FileIcon className="w-8 h-8 text-red-400 mb-1" />
          <span className="text-xs text-red-300 font-medium">PDF</span>
        </div>
      );
    } else {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center bg-blue-900/20 p-2">
          <FileIcon className="w-8 h-8 text-blue-400 mb-1" />
          <span className="text-xs text-blue-300 font-medium text-center break-all px-1">
            {file.name.split('.').pop()?.toUpperCase()}
          </span>
        </div>
      );
    }
  };

  if (files.length === 0) {
    return (
      <div className="w-full bg-stone-800 border border-stone-700 rounded-lg p-4 mb-4">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-medium text-stone-300 uppercase tracking-widest">
            Reference Files
          </h2>
        </div>
        <div className="flex flex-col items-center justify-center py-6 border-2 border-dashed border-stone-700 rounded-lg">
          <FileIcon className="w-8 h-8 text-stone-600 mb-2" />
          <p className="text-stone-500 text-sm mb-3">No reference files uploaded</p>
          <button
            onClick={onUpload}
            className="bg-stone-700 text-stone-200 font-medium py-2 px-4 rounded-md hover:bg-stone-600 transition-colors duration-200 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-amber-500"
          >
            Upload Files
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full bg-stone-800 border border-stone-700 rounded-lg p-4 mb-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-medium text-stone-300 uppercase tracking-widest">
          Reference Files ({files.length})
        </h2>
        <button
          onClick={onUpload}
          className="bg-stone-700 text-stone-200 font-medium py-1.5 px-3 rounded-md hover:bg-stone-600 transition-colors duration-200 text-xs focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-amber-500"
        >
          Add More
        </button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {files.map((file) => (
          <div key={file.id} className="relative group">
            <div className="aspect-square rounded-md overflow-hidden border border-stone-700 bg-stone-900">
              {renderFilePreview(file)}
            </div>
            <button
              onClick={() => onRemove(file.id)}
              className="absolute top-1.5 right-1.5 bg-black/60 p-1 rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity focus:opacity-100 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-black focus-visible:ring-amber-500"
              aria-label={`Remove ${file.name}`}
            >
              <XCircleIcon className="w-4 h-4" />
            </button>
            <div className="mt-1 px-1">
              <p className="text-xs text-stone-400 truncate" title={file.name}>
                {file.name}
              </p>
              <p className="text-xs text-stone-500">
                {formatFileSize(file.size)}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ReferenceFiles;
