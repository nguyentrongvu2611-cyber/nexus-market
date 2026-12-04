import { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, X } from 'lucide-react';
import { uploadFile } from '../api/client';
import { useToast } from '../context/ToastContext';

export default function AvatarUpload({ currentAvatar, name, onAvatarChange }) {
  const [preview, setPreview] = useState(currentAvatar);
  const [uploading, setUploading] = useState(false);
  const [isZoomOpen, setIsZoomOpen] = useState(false);
  const fileInputRef = useRef(null);
  const toast = useToast();

  useEffect(() => {
    setPreview(currentAvatar);
  }, [currentAvatar]);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Dung lượng ảnh tối đa 5MB.');
      return;
    }

    const localPreview = URL.createObjectURL(file);
    setPreview(localPreview);
    setUploading(true);

    try {
      const res = await uploadFile(file);
      const url = res.data?.url || res.url;
      if (url) {
        setPreview(url);
        onAvatarChange(url);
        toast.success('Đã tải ảnh đại diện lên thành công!');
      }
    } catch (err) {
      toast.error(err.message || 'Lỗi khi tải ảnh lên máy chủ.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col items-center">
      <div
        className="relative w-32 h-32 rounded-full bg-gray-100 border-2 border-gray-200 overflow-hidden group cursor-pointer"
        onClick={() => preview && setIsZoomOpen(true)}
      >
        {preview ? (
          <img
            src={preview}
            alt="Avatar"
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-4xl text-gray-400 font-bold">
            {name?.charAt(0)?.toUpperCase() || 'U'}
          </div>
        )}

        {uploading ? (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
            <Loader2 className="w-8 h-8 text-white animate-spin" />
          </div>
        ) : (
          <div
            className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
          >
            <Camera className="w-8 h-8 text-white" />
          </div>
        )}
      </div>

      <input
        type="file"
        accept="image/*"
        className="hidden"
        ref={fileInputRef}
        onChange={handleFileChange}
      />
      <p className="text-xs text-gray-500 mt-2">
        Nhấn vào ảnh để xem hoặc thay đổi (Tối đa 5MB)
      </p>

      {isZoomOpen && preview && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setIsZoomOpen(false)}
        >
          <div className="relative max-w-3xl w-full max-h-[90vh]">
            <button
              onClick={() => setIsZoomOpen(false)}
              className="absolute -top-10 right-0 text-white hover:text-gray-300"
            >
              <X className="w-8 h-8" />
            </button>
            <img
              src={preview}
              alt="Zoom"
              className="w-full h-full object-contain rounded-lg"
            />
          </div>
        </div>
      )}
    </div>
  );
}