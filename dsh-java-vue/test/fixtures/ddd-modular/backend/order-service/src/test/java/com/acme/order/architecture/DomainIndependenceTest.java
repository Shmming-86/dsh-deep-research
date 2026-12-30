package com.acme.order.architecture;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.lang.ArchRule;
import org.junit.jupiter.api.Test;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

/**
 * Enforces the dependency direction documented in docs/DDD-BASELINE.md section 3.
 */
class DomainIndependenceTest {

    private static final JavaClasses CLASSES =
            new ClassFileImporter().importPackages("com.acme.order");

    @Test
    void domainDoesNotDependOnFrameworksOrOuterLayers() {
        ArchRule rule = noClasses()
                .that().resideInAPackage("com.acme.order.domain..")
                .should().dependOnClassesThat().resideInAnyPackage(
                        "org.springframework..",
                        "jakarta..",
                        "org.hibernate..",
                        "com.fasterxml.jackson..",
                        "com.acme.order.infrastructure..",
                        "com.acme.order.interfaces..",
                        "com.acme.order.application..");

        rule.check(CLASSES);
    }

    @Test
    void applicationDoesNotDependOnWebOrPersistenceAdapters() {
        ArchRule rule = noClasses()
                .that().resideInAPackage("com.acme.order.application..")
                .should().dependOnClassesThat().resideInAnyPackage(
                        "com.acme.order.interfaces..",
                        "com.acme.order.infrastructure..");

        rule.check(CLASSES);
    }
}
