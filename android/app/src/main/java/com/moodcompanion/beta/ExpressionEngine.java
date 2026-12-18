package com.moodcompanion.beta;

import android.content.Context;
import androidx.camera.core.ImageProxy;
import org.opencv.android.OpenCVLoader;
import org.opencv.core.*;
import org.opencv.dnn.*;
import org.opencv.imgproc.Imgproc;
import org.opencv.calib3d.Calib3d;
import org.opencv.objdetect.FaceDetectorYN;
import java.io.*;
import java.nio.ByteBuffer;

final class ExpressionEngine {
    private final FaceDetectorYN detector;
    private final Net network;
    private final MoodLogic logic = new MoodLogic();
    ExpressionEngine(Context ctx) throws IOException {
        if (!OpenCVLoader.initLocal()) throw new IOException("OpenCV unavailable");
        detector=FaceDetectorYN.create(copy(ctx,"face_detection_yunet_2023mar.onnx"),"",new Size(320,320),.75f,.3f,5000);
        network=Dnn.readNetFromONNX(copy(ctx,"facial_expression_recognition_mobilefacenet_2022july.onnx"));
    }
    private static String copy(Context c,String name) throws IOException {
        File file=new File(c.getCacheDir(),name);
        try(InputStream in=c.getAssets().open(name); OutputStream out=new FileOutputStream(file)) { byte[] bytes=new byte[8192]; int n; while((n=in.read(bytes))!=-1)out.write(bytes,0,n); }
        return file.getAbsolutePath();
    }
    record Result(String mood,String detail) {}
    synchronized Result analyze(ImageProxy frame) {
        Mat rgba=new Mat(), bgr=new Mat(), rotated=new Mat(), faces=new Mat(), crop=new Mat(), blob=null, out=null, transform=null;
        MatOfPoint2f src=new MatOfPoint2f(), dst=new MatOfPoint2f();
        try {
            int width=frame.getWidth(), height=frame.getHeight();
            ImageProxy.PlaneProxy plane=frame.getPlanes()[0];
            ByteBuffer buffer=plane.getBuffer();
            rgba.create(height,width,CvType.CV_8UC4);
            byte[] row=new byte[width*4];
            for(int y=0;y<height;y++) {
                buffer.position(y*plane.getRowStride()); buffer.get(row);
                rgba.put(y,0,row);
            }
            Imgproc.cvtColor(rgba,bgr,Imgproc.COLOR_RGBA2BGR);
            int rotation=frame.getImageInfo().getRotationDegrees();
            if(rotation==90) Core.rotate(bgr,rotated,Core.ROTATE_90_CLOCKWISE);
            else if(rotation==180) Core.rotate(bgr,rotated,Core.ROTATE_180);
            else if(rotation==270) Core.rotate(bgr,rotated,Core.ROTATE_90_COUNTERCLOCKWISE);
            else bgr.copyTo(rotated);
            int w=rotated.cols(), h=rotated.rows();
            detector.setInputSize(new Size(w,h)); detector.detect(rotated,faces);
            if(faces.rows()!=1) return uncertain(faces.rows()==0?"No face in frame":"Use the camera alone");
            float[] f=new float[15]; faces.get(0,0,f);
            if(Math.min(f[2],f[3])<54 || f[0]<-3 || f[1]<-3 || f[0]+f[2]>w+3 || f[1]+f[3]>h+3) return uncertain("Center your face");
            if(Math.abs(f[8]-(f[4]+f[6])/2)>f[2]*.22) return uncertain("Look straight ahead");
            src.fromArray(new Point(f[4],f[5]),new Point(f[6],f[7]),new Point(f[8],f[9]),new Point(f[10],f[11]),new Point(f[12],f[13]));
            dst.fromArray(new Point(38.2946,51.6963),new Point(73.5318,51.5014),new Point(56.0252,71.7366),new Point(41.5493,92.3655),new Point(70.7299,92.2041));
            transform=Calib3d.estimateAffinePartial2D(src,dst);
            if(transform.empty()) return uncertain("Face alignment unavailable");
            Imgproc.warpAffine(rotated,crop,transform,new Size(112,112));
            Scalar mean=Core.mean(crop);
            double light=(mean.val[0]+mean.val[1]+mean.val[2])/3;
            if(light<=32||light>=235) return uncertain("Try even lighting");
            blob=Dnn.blobFromImage(crop,1.0/127.5,new Size(112,112),new Scalar(127.5,127.5,127.5),true,false);
            network.setInput(blob); out=network.forward();
            if(out.total()!=7) return uncertain("Unexpected model output");
            float[] logits=new float[7]; out.get(0,0,logits);
            double max=-Double.MAX_VALUE,total=0; for(float v:logits) {if(!Float.isFinite(v))return uncertain("Invalid model output"); max=Math.max(max,v);}
            double[] scores=new double[7];
            for(int i=0;i<7;i++){scores[i]=Math.exp(logits[i]-max);total+=scores[i];}
            for(int i=0;i<7;i++)scores[i]/=total;
            String mood=logic.update(scores);
            StringBuilder detail=new StringBuilder();
            for(int i=0;i<7;i++) detail.append(MoodLogic.LABELS[i]).append(" ").append(Math.round(scores[i]*100)).append("%  ");
            return new Result(mood,detail.toString());
        } catch(RuntimeException e){ return uncertain("Analysis unavailable"); }
        finally {
            for(Mat m:new Mat[]{rgba,bgr,rotated,faces,crop,src,dst,blob,out,transform}) if(m!=null)m.release();
        }
    }
    private Result uncertain(String detail){logic.reset();return new Result("Uncertain",detail);}
    synchronized void reset(){logic.reset();}
}
