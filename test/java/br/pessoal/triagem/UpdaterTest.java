package br.pessoal.triagem;
import com.sun.net.httpserver.*; import java.io.*; import java.net.*; import java.nio.file.*; import java.security.*; import java.util.*;
public class UpdaterTest {
    static Map<String,byte[]> site=new HashMap<String,byte[]>();
    static void ok(String n, boolean v){System.out.println((v?"OK   ":"FALHA ")+n);}
    static String sha(String s)throws Exception{return String.format("%064x",new java.math.BigInteger(1,MessageDigest.getInstance("SHA-256").digest(s.getBytes("UTF-8"))));}
    static void pub(int v,int nat,String html,String hash,String name)throws Exception{site.clear();site.put("index.html",html.getBytes("UTF-8"));
        site.put("version.json",("{\"versao\":"+v+",\"minNativo\":"+nat+",\"arquivos\":{\""+name+"\":\""+hash+"\"}}").getBytes("UTF-8"));}
    static boolean fails(Updater u){try{u.check();return false;}catch(Exception e){return true;}}
    public static void main(String[] a)throws Exception{
        HttpServer s=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        s.createContext("/",new HttpHandler(){public void handle(HttpExchange x)throws IOException{byte[] b=site.get(x.getRequestURI().getPath().substring(1));
            if(b==null)x.sendResponseHeaders(404,-1);else{x.sendResponseHeaders(200,b.length);x.getResponseBody().write(b);}x.close();}});s.start();
        File r=Files.createTempDirectory("u").toFile();Updater u=new Updater(r,"http://127.0.0.1:"+s.getAddress().getPort()+"/",2);
        ok("servidor fora: erro, segue na atual",fails(u)&&u.current()==0);
        pub(2,2,"x",sha("x"),"index.html");ok("mesma versao: nada",u.check()==0);
        pub(3,2,"tres",sha("outra"),"index.html");ok("arquivo corrompido recusado",fails(u)&&u.current()==0&&r.list().length==0);
        pub(3,2,"tres",sha("tres"),"index.html");ok("baixa a 3",u.check()==3&&u.current()==3&&new String(Updater.read(new File(u.dir(3),"index.html"))).equals("tres"));
        ok("nao baixa de novo",u.check()==0);
        pub(4,3,"q",sha("q"),"index.html");ok("exige APK novo",u.check()==-1&&u.current()==3);
        pub(4,2,"q",sha("q"),"../fora.html");ok("nome malicioso recusado",fails(u)&&u.current()==3);
        pub(4,2,"q",sha("q"),"index.html");ok("baixa a 4",u.check()==4&&u.current()==4);
        u.markBad(4);ok("4 com defeito: volta para a 3 e nao rebaixa",u.current()==3&&u.check()==0);
        pub(5,2,"c",sha("c"),"index.html");ok("5 corrige",u.check()==5&&u.current()==5);
        ok("APK mais novo vence downloads antigos",new Updater(r,"",6).current()==0);s.stop(0);
    }}
