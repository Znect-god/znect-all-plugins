package com.znect.filebridge;

import java.io.IOException;
import java.util.*;

final class TransferRules {
    private TransferRules() {}
    static String safeName(String s){
        String clean=s==null?"file":s.replaceAll("[\\\\/\\p{Cntrl}]","_").trim();
        if(clean.isEmpty()||clean.equals(".")||clean.equals(".."))return "file";
        return clean;
    }
    static boolean validRepo(String r){
        return r!=null&&r.matches("[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+")&&!Arrays.asList(r.split("/")).contains("..")&&!Arrays.asList(r.split("/")).contains(".");
    }
    static String uniqueName(String name,Set<String> normalizedNames)throws IOException{
        if(!normalizedNames.contains(name.toLowerCase(Locale.ROOT)))return name;
        int dot=name.lastIndexOf('.');
        String base=dot>0?name.substring(0,dot):name, ext=dot>0?name.substring(dot):"";
        for(int i=1;i<10000;i++){
            String candidate=base+" ("+i+")"+ext;
            if(!normalizedNames.contains(candidate.toLowerCase(Locale.ROOT)))return candidate;
        }
        throw new IOException("Слишком много совпадающих имён");
    }
    static String category(String name){
        String safe=safeName(name); int dot=safe.lastIndexOf('.');
        String ext=dot>0?safe.substring(dot+1).toLowerCase(Locale.ROOT):"";
        switch(ext){
            case "apk": case "aab": case "apks": case "xapk": return "APK";
            case "zip": case "7z": case "rar": case "tar": case "gz": case "xz": return "Archives";
            case "pdf": case "doc": case "docx": case "txt": case "md": case "odt": case "xlsx": case "csv": case "pptx": return "Documents";
            case "png": case "jpg": case "jpeg": case "gif": case "webp": case "svg": return "Images";
            case "java": case "kt": case "xml": case "json": case "py": case "js": case "ts": case "gradle": case "yml": case "yaml": return "Source";
            default: return "Other";
        }
    }
    static String syncKey(String repo,String folder,long id,long size,String digest){
        return repo.toLowerCase(Locale.ROOT)+"|"+folder+"|"+id+"|"+size+"|"+digest;
    }
}
