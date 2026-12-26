import java.sql.*;
import java.lang.reflect.*;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import molclass.models.MurckoScaffoldCore;
import org.openscience.cdk.interfaces.IAtomContainer;
import org.openscience.cdk.graph.Cycles;

/** Read-only by default. Runs beside the deployed predictor using its exact chemistry libraries. */
public class ScaffoldAudit {
  public static void main(String[] args) throws Exception {
    boolean repair = Arrays.asList(args).contains("--repair");
    boolean diagnose = Arrays.asList(args).contains("--diagnose-failures");
    String schema = System.getenv().getOrDefault("MOLCLASS_V3_SCHEMA", "molclass_v3");
    if (!schema.matches("[A-Za-z0-9_]+")) throw new IllegalArgumentException("Invalid schema");
    var core = new MurckoScaffoldCore(schema);
    Method reader = MurckoScaffoldCore.class.getDeclaredMethod("readForScaffolding", byte[].class, String.class);
    reader.setAccessible(true);
    Map<String,Integer> totals = new TreeMap<>();
    try (Connection db = DriverManager.getConnection(System.getenv("MOLCLASS_JDBC_URL"), System.getenv("MOLCLASS_DB_USER"), System.getenv("MOLCLASS_DB_PASSWORD"))) {
      db.setReadOnly(!repair);
      List<Long> ids = new ArrayList<>();
      try (var stmt=db.createStatement(); var rows=stmt.executeQuery("SELECT m.molecule_id FROM `"+schema+"`.molecule m WHERE NOT EXISTS (SELECT 1 FROM `"+schema+"`.molecule_scaffold ms WHERE ms.molecule_id=m.molecule_id) ORDER BY m.molecule_id")) {
        while(rows.next()) ids.add(rows.getLong(1));
      }
      if (repair || diagnose) {
        Set<Long> selected = new HashSet<>();
        for (String line : Files.readAllLines(Path.of("/audit/audit.tsv"))) {
          String[] fields=line.split("\\t");
          if(fields.length>=3 && fields[1].equals(repair?"RECOVERABLE":"CALCULATION_FAILED")) selected.add(Long.parseLong(fields[0]));
        }
        ids.removeIf(id -> !selected.contains(id));
      }
      System.out.println("molecule_id\tstatus\thas_predictions");
      for(long id:ids) {
        String status; boolean predicted=false; String stage="READ";
        try (var stmt=db.prepareStatement("SELECT normalized_structure,canonical_smiles,EXISTS(SELECT 1 FROM `"+schema+"`.prediction_result pr WHERE pr.molecule_id=m.molecule_id) FROM `"+schema+"`.molecule m WHERE molecule_id=?")) {
          stmt.setLong(1,id);
          try(var row=stmt.executeQuery()) {
            if(!row.next()) continue;
            predicted=row.getBoolean(3);
            IAtomContainer mol=(IAtomContainer)reader.invoke(core,row.getBytes(1),row.getString(2));
            if(Cycles.mcb(mol).numberOfCycles()==0) status="ACYCLIC";
            else {
              stage="FRAMEWORK";
              String framework=core.frameworkSmilesFor(mol);
              if(framework==null) status="NO_FRAMEWORK";
              else {
                stage="FINGERPRINT";
                core.frameworkFingerprint(framework); // Must also work for domain assessment.
                status=repair ? (core.ensureScaffold(db,id).isPresent()?"REPAIRED":"UNRESOLVED") : "RECOVERABLE";
              }
            }
          }
        } catch(Exception e) { Throwable cause=e instanceof InvocationTargetException ? e.getCause() : e; status=diagnose ? "FAILED_"+stage+"_"+cause.getClass().getSimpleName() : "CALCULATION_FAILED"; }
        totals.merge(status,1,Integer::sum);
        if(predicted) totals.merge(status+"_WITH_PREDICTIONS",1,Integer::sum);
        System.out.println(id+"\t"+status+"\t"+predicted);
        Thread.sleep(10); // Keep one bounded audit gentle on the live database.
      }
    }
    System.err.println("SUMMARY "+totals);
  }
}
